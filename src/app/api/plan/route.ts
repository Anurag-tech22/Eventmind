import { planEvent } from '@/agents/orchestrator';
import { isPastDate } from '@/lib/dates';
import { loadEnv } from '@/lib/env';
import { parseJsonStrict } from '@/lib/json';
import { createProvider } from '@/lib/provider-factory';
import { createRateLimiter } from '@/lib/rate-limit';
import { formatSse } from '@/lib/sse';
import type { LlmProvider } from '@/llm/provider';
import { planRequestSchema, type EventInput } from '@/schemas/event';

/** Forces Node.js runtime execution for streaming SSE and Gemini SDK calls. */
export const runtime = 'nodejs';
/** Disables Next.js static caching on the streaming planning endpoint. */
export const dynamic = 'force-dynamic';
/** Allows up to 60 seconds for multi-agent draft and review loops. */
export const maxDuration = 60;

const MAX_BODY_BYTES = 2_048;
const MAX_KEY_LENGTH = 64;
const RATE_LIMIT_PER_MINUTE = 6;
const GLOBAL_LIMIT_PER_MINUTE = 60;
const RATE_WINDOW_MS = 60_000;
const MAX_TRACKED_KEYS = 5_000;
const RETRY_AFTER_SECONDS = '60';
const BODY_TOO_LARGE_ERROR = { ok: false, status: 413, message: 'Request is too large.' } as const;

const limiter = createRateLimiter({
  limit: RATE_LIMIT_PER_MINUTE,
  windowMs: RATE_WINDOW_MS,
  maxKeys: MAX_TRACKED_KEYS,
});
const globalLimiter = createRateLimiter({
  limit: GLOBAL_LIMIT_PER_MINUTE,
  windowMs: RATE_WINDOW_MS,
  maxKeys: 1,
});

const IP_TOKEN = /^[a-fA-F0-9:.]+$/;

function normalizeIp(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (trimmed === undefined || trimmed === '' || !IP_TOKEN.test(trimmed)) return null;
  return trimmed.slice(0, MAX_KEY_LENGTH);
}

function clientKey(request: Request): string {
  const vercelIp =
    process.env.VERCEL === '1'
      ? normalizeIp(request.headers.get('x-vercel-forwarded-for')?.split(',')[0])
      : null;
  // Prefer the rightmost proxy-appended hop on X-Forwarded-For to prevent client IP spoofing.
  const forwardedIp = normalizeIp(request.headers.get('x-forwarded-for')?.split(',').at(-1));
  const realIp =
    request.headers.get('x-forwarded-for') === null
      ? normalizeIp(request.headers.get('x-real-ip') ?? undefined)
      : null;
  return vercelIp ?? forwardedIp ?? realIp ?? 'anonymous';
}

function jsonError(status: number, error: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function hasJsonContentType(request: Request): boolean {
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  return mediaType === 'application/json';
}

type BodyReadResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly status: number; readonly message: string };

async function readStreamLimited(body: ReadableStream<Uint8Array>): Promise<BodyReadResult> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return BODY_TOO_LARGE_ERROR;
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(combined) };
  } catch {
    return { ok: false, status: 400, message: 'Request body must be valid UTF-8.' };
  }
}

async function readBodyLimited(request: Request): Promise<BodyReadResult> {
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { ok: false, status: 400, message: 'Invalid Content-Length header.' };
    }
    if (Number(contentLength) > MAX_BODY_BYTES) return BODY_TOO_LARGE_ERROR;
  }

  if (request.body === null) {
    const text = await request.text();
    return Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES
      ? BODY_TOO_LARGE_ERROR
      : { ok: true, text };
  }

  return readStreamLimited(request.body);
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
      'Retry-After': RETRY_AFTER_SECONDS,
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
