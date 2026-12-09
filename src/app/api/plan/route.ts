import { planEvent } from '@/agents/orchestrator';
import { isPastDate } from '@/lib/dates';
import { loadEnv } from '@/lib/env';
import { parseJsonStrict } from '@/lib/json';
import { createProvider } from '@/lib/provider-factory';
import { createRateLimiter } from '@/lib/rate-limit';
import { formatSse } from '@/lib/sse';
import type { LlmProvider } from '@/llm/provider';
import { planRequestSchema, type EventInput } from '@/schemas/event';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_BODY_BYTES = 2_048;
const limiter = createRateLimiter({ limit: 6, windowMs: 60_000, maxKeys: 5_000 });
const globalLimiter = createRateLimiter({ limit: 60, windowMs: 60_000, maxKeys: 1 });

function clientKey(request: Request): string {
  const candidate =
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('cf-connecting-ip')?.trim() ??
    request.headers.get('x-real-ip')?.trim() ??
    // Use rightmost proxy-appended IP when behind reverse proxies such as Cloud Run.
    request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  return candidate !== undefined && candidate !== '' ? candidate.slice(0, 64) : 'anonymous';
}

function jsonError(status: number, error: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error }, { status, headers });
}

function hasJsonContentType(request: Request): boolean {
  const header = request.headers.get('content-type');
  return header?.toLowerCase().includes('application/json') ?? false;
}

async function readBodyLimited(
  request: Request,
): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { ok: false, status: 400, message: 'Invalid Content-Length header.' };
    }
    if (Number(contentLength) > MAX_BODY_BYTES) {
      return { ok: false, status: 413, message: 'Request is too large.' };
    }
  }

  if (request.body === null) {
    const text = await request.text();
    return Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES
      ? { ok: false, status: 413, message: 'Request is too large.' }
      : { ok: true, text };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      await reader.cancel();
      return { ok: false, status: 413, message: 'Request is too large.' };
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(combined) };
}

type ValidatedPlanRequest =
  | { readonly ok: true; readonly eventInput: EventInput; readonly now: () => Date }
  | { readonly ok: false; readonly response: Response };

async function parseValidatedRequest(request: Request): Promise<ValidatedPlanRequest> {
  if (!hasJsonContentType(request)) {
    return { ok: false, response: jsonError(415, 'Content-Type must be application/json.') };
  }
  const rawBody = await readBodyLimited(request);
  if (!rawBody.ok) {
    return { ok: false, response: jsonError(rawBody.status, rawBody.message) };
  }
  const body = parseJsonStrict(rawBody.text);
  if (!body.ok) {
    return { ok: false, response: jsonError(400, 'Request body must be valid JSON.') };
  }
  const parsed = planRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return {
      ok: false,
      response: jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid event details.'),
    };
  }
  const { tzOffsetMinutes, ...eventInput } = parsed.data;
  const now = (): Date =>
    tzOffsetMinutes === undefined ? new Date() : new Date(Date.now() - tzOffsetMinutes * 60_000);
  if (isPastDate(eventInput.date, now())) {
    return { ok: false, response: jsonError(400, 'The event date is in the past.') };
  }
  return { ok: true, eventInput, now };
}

function createPlannerStream(
  eventInput: EventInput,
  provider: LlmProvider,
  now: () => Date,
  requestSignal: AbortSignal,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const abortController = new AbortController();
  const onRequestAbort = (): void => {
    abortController.abort();
  };
  requestSignal.addEventListener('abort', onRequestAbort, { once: true });

  let closed = false;
  const safeClose = (controller: ReadableStreamDefaultController<Uint8Array>): void => {
    if (closed) return;
    closed = true;
    controller.close();
  };

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of planEvent(eventInput, {
          provider,
          now,
          signal: abortController.signal,
        })) {
          if (abortController.signal.aborted || closed) break;
          controller.enqueue(encoder.encode(formatSse(event)));
        }
      } catch {
        if (!abortController.signal.aborted && !closed) {
          controller.enqueue(
            encoder.encode(
              formatSse({
                type: 'error',
                message: 'Planning failed unexpectedly. Please try again.',
              }),
            ),
          );
        }
      } finally {
        requestSignal.removeEventListener('abort', onRequestAbort);
        safeClose(controller);
      }
    },
    cancel() {
      closed = true;
      abortController.abort();
    },
  });
}

/** Handles validated event-planning requests and streams multi-agent progress over SSE. */
export async function POST(request: Request): Promise<Response> {
  if (!limiter.check(clientKey(request)) || !globalLimiter.check('global')) {
    return jsonError(429, 'Too many requests. Please wait a minute and try again.', {
      'Retry-After': '60',
    });
  }

  const validated = await parseValidatedRequest(request);
  if (!validated.ok) return validated.response;

  let provider: LlmProvider;
  try {
    provider = createProvider(loadEnv(), validated.now);
  } catch {
    return jsonError(500, 'The server is not configured correctly.');
  }

  const stream = createPlannerStream(validated.eventInput, provider, validated.now, request.signal);
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
