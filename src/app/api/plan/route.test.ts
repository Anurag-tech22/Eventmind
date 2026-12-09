import { afterEach, describe, expect, it, vi } from 'vitest';
import * as orchestrator from '@/agents/orchestrator';
import { parseSseBuffer } from '@/lib/sse';
import { EVENT } from '@/test/fixtures';
import { POST } from './route';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

let counter = 0;
function post(
  body: BodyInit | null,
  ip = `10.0.0.${++counter}`,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  return POST(
    new Request('http://localhost/api/plan', {
      method: 'POST',
      body,
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': ip,
        ...extraHeaders,
      },
    }),
  );
}
const future = (): string => new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);

describe('POST /api/plan', () => {
  it('streams agent events ending in a plan', async () => {
    const response = await post(
      JSON.stringify({ ...EVENT, date: future(), tzOffsetMinutes: -330 }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const { events } = parseSseBuffer(await response.text());
    expect(events[0]?.type).toBe('assignments');
    expect(events.at(-1)?.type).toBe('done');
  });

  it('validates content-type, headers, and input boundaries safely', async () => {
    const wrongType = await POST(
      new Request('http://localhost/api/plan', {
        method: 'POST',
        body: '{}',
        headers: { 'content-type': 'text/plain', 'x-forwarded-for': '10.99.0.1' },
      }),
    );
    expect(wrongType.status).toBe(415);
    expect((await post('{}', undefined, { 'content-length': '-1' })).status).toBe(400);
    expect((await post(new Uint8Array([0xff, 0xfe]))).status).toBe(400);
    expect((await post('not json')).status).toBe(400);
    expect((await post(JSON.stringify({ ...EVENT, guests: -1, date: future() }))).status).toBe(400);
    expect((await post(JSON.stringify({ ...EVENT, date: '2020-01-01' }))).status).toBe(400);
    expect((await post('x'.repeat(5_000))).status).toBe(413);
    expect((await post('₹'.repeat(900))).status).toBe(413);
    expect((await post(null, undefined, { 'content-length': '5000' })).status).toBe(413);
  });

  it('returns 500 when server environment config is invalid', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'short');
    const response = await post(JSON.stringify({ ...EVENT, date: future() }));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'The server is not configured correctly.' });
  });

  it('emits an SSE error event if planning throws mid-stream and handles cancel cleanly', async () => {
    async function* failingPlan(): ReturnType<typeof orchestrator.planEvent> {
      await Promise.resolve();
      yield { type: 'working', task: 'schedule', attempt: 1 };
      throw new Error('unexpected failure');
    }
    vi.spyOn(orchestrator, 'planEvent').mockImplementationOnce(failingPlan);
    const response = await post(JSON.stringify({ ...EVENT, date: future() }));
    const { events } = parseSseBuffer(await response.text());
    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Planning failed unexpectedly. Please try again.',
    });

    const cancelRes = await post(JSON.stringify({ ...EVENT, date: future() }));
    await cancelRes.body?.cancel();
  });

  it('rate limits by rightmost proxy-appended IP and ignores spoofed forwarding headers', async () => {
    const body = JSON.stringify({ ...EVENT, guests: 0 });
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) {
      // Spoofing leftmost x-forwarded-for or alternative forwarding headers must not bypass rate limits.
      statuses.push(
        (
          await post(body, `198.51.100.${i}, 203.0.113.9`, {
            'x-vercel-forwarded-for': `192.0.2.${i}`,
            'x-real-ip': `198.18.0.${i}`,
          })
        ).status,
      );
    }
    expect(statuses.at(-1)).toBe(429);
  });
});
