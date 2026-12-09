import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { register } from '@/instrumentation';
import { middleware } from '@/middleware';
import { EVENT, NOW } from '@/test/fixtures';
import { buildCsp, securityHeaders } from './csp';
import {
  addDays,
  fromMinutes,
  isPastDate,
  maxDate,
  toIsoDate,
  toIsoDateInOffset,
  toMinutes,
} from './dates';
import { loadEnv } from './env';
import { formatInr, titleCase } from './format';
import { validateForm } from './form';
import { parseJsonLoose, parseJsonStrict } from './json';
import { applyEvents, failIfUnfinished, initialPlanState, openConcerns } from './plan-state';
import { createRateLimiter } from './rate-limit';
import { errorMessage, withRetry, withTimeout } from './resilience';
import { formatSse, parseSseBuffer } from './sse';
import { validPlan } from '@/test/fixtures';
import type { AgentEvent } from '@/schemas/events';

describe('dates', () => {
  it('does date, time, and timezone-offset arithmetic', () => {
    expect(toIsoDate(NOW)).toBe('2026-12-09');
    expect(toIsoDateInOffset(new Date('2026-12-09T20:00:00Z'), -330)).toBe('2026-12-10');
    expect(isPastDate('2026-12-09', new Date('2026-12-09T20:00:00Z'), -330)).toBe(true);
    expect(isPastDate('2026-12-10', new Date('2026-12-09T20:00:00Z'), -330)).toBe(false);
    expect(isPastDate('2026-12-08', NOW)).toBe(true);
    expect(isPastDate('2026-12-09', NOW)).toBe(false);
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(maxDate('2026-01-01', '2026-02-01')).toBe('2026-02-01');
    expect(maxDate('2026-03-01', '2026-02-01')).toBe('2026-03-01');
    expect(toMinutes('07:30')).toBe(450);
    expect(toMinutes('07')).toBe(420);
    expect(fromMinutes(450)).toBe('07:30');
    expect(fromMinutes(99_999)).toBe('23:59');
    expect(fromMinutes(-5)).toBe('00:00');
  });
});

describe('json', () => {
  it('repairs fences and surrounding prose but not garbage', () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseJsonLoose('Here you go: {"a":1} enjoy')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseJsonLoose('nothing').ok).toBe(false);
    expect(parseJsonLoose('{broken').ok).toBe(false);
    expect(parseJsonStrict('{"a":1}').ok).toBe(true);
    expect(parseJsonStrict('```{}```').ok).toBe(false);
  });
});

describe('resilience', () => {
  it('retries with backoff until success', async () => {
    let calls = 0;
    const result = await withRetry(
      () => {
        calls += 1;
        return calls < 3 ? Promise.reject(new Error('flaky')) : Promise.resolve('fine');
      },
      { retries: 2, baseDelayMs: 1, timeoutMs: 100 },
    );
    expect(result).toEqual({ ok: true, value: 'fine' });
    expect(calls).toBe(3);
  });
  it('reports the last error when retries run out, times out, and respects AbortSignal', async () => {
    const failed = await withRetry(() => Promise.reject(new Error('nope')), {
      retries: 1,
      baseDelayMs: 1,
      timeoutMs: 100,
    });
    expect(failed).toEqual({ ok: false, error: 'nope' });
    await expect(withTimeout(() => new Promise<never>(() => undefined), 10)).rejects.toThrow(
      'Timed out',
    );
    const preAborted = new AbortController();
    preAborted.abort();
    expect(
      await withRetry(
        () => Promise.resolve('x'),
        { retries: 2, baseDelayMs: 10, timeoutMs: 50 },
        preAborted.signal,
      ),
    ).toEqual({ ok: false, error: 'Aborted' });
    await expect(
      withTimeout(() => new Promise<never>(() => undefined), 1_000, preAborted.signal),
    ).rejects.toThrow('Aborted');

    const midSleep = new AbortController();
    setTimeout(() => {
      midSleep.abort();
    }, 5);
    const abortedSleep = await withRetry(
      () => Promise.reject(new Error('fail-once')),
      { retries: 2, baseDelayMs: 500, timeoutMs: 100 },
      midSleep.signal,
    );
    expect(abortedSleep).toEqual({ ok: false, error: 'Aborted' });

    const midTask = new AbortController();
    setTimeout(() => {
      midTask.abort();
    }, 5);
    const abortedTask = await withRetry(
      () => new Promise<string>(() => undefined),
      { retries: 2, baseDelayMs: 10, timeoutMs: 1_000 },
      midTask.signal,
    );
    expect(abortedTask).toEqual({ ok: false, error: 'Aborted' });
    expect(errorMessage('str')).toBe('Unknown error');
  });
});

describe('rate limiter', () => {
  it('blocks after the limit, protects active keys under flood, and recovers after expiry', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1_000, maxKeys: 2 });
    expect([limiter.check('a', 0), limiter.check('a', 1), limiter.check('a', 2)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.check('a', 1_500)).toBe(true);
    expect(limiter.check('b', 1_500)).toBe(true);
    // Active capacity reached: flood key 'c' is rejected without evicting 'a'.
    expect(limiter.check('c', 1_500)).toBe(false);
    expect(limiter.check('a', 1_501)).toBe(true);
    expect(limiter.check('a', 1_502)).toBe(false);
    // After window expiry, stale entries are pruned cleanly so new keys succeed.
    expect(limiter.check('c', 3_000)).toBe(true);
    expect(createRateLimiter({ limit: 1, windowMs: 10, maxKeys: 1 }).check('z')).toBe(true);
  });
});

describe('env and instrumentation', () => {
  it('applies defaults and treats blanks as unset', () => {
    expect(loadEnv({})).toEqual({ GEMINI_MODEL: 'gemini-3.5-flash-lite' });
    expect(loadEnv({ GEMINI_API_KEY: '  ', GEMINI_MODEL: '' }).GEMINI_API_KEY).toBeUndefined();
    expect(loadEnv({ GEMINI_API_KEY: 'abcdefghijkl' }).GEMINI_API_KEY).toBe('abcdefghijkl');
  });
  it('rejects malformed values', () => {
    expect(() => loadEnv({ GEMINI_API_KEY: 'short' })).toThrow(/Invalid environment/);
  });
  it('validates env in instrumentation when running under nodejs runtime', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    await expect(register()).resolves.toBeUndefined();
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    await expect(register()).resolves.toBeUndefined();
    vi.unstubAllEnvs();
  });
});

describe('sse', () => {
  const event: AgentEvent = { type: 'working', task: 'budget', attempt: 1 };
  it('round-trips frames and keeps partial frames in the buffer', () => {
    const frame = formatSse(event);
    expect(parseSseBuffer(frame + frame.slice(0, 10))).toEqual({
      events: [event],
      rest: frame.slice(0, 10),
    });
  });
  it('ignores malformed or invalid frames', () => {
    const input = 'event: ping\n\ndata: {oops\n\ndata: {"type":"nope"}\n\n';
    expect(parseSseBuffer(input)).toEqual({ events: [], rest: '' });
  });
});

describe('form validation', () => {
  const good = { eventType: 'Wedding', date: '2027-01-20', budget: '500000', guests: '100' };
  it('accepts valid values', () => {
    expect(validateForm(good, NOW)).toEqual({
      input: { ...EVENT, eventType: 'Wedding', guests: 100 },
      errors: {},
    });
  });
  it('reports a friendly error per field', () => {
    const { input, errors } = validateForm(
      { eventType: '', date: '', budget: '', guests: '0' },
      NOW,
    );
    expect(input).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(['budget', 'date', 'eventType', 'guests']);
    expect(errors.budget).toBe('Enter a number');
  });
  it('rejects past dates', () => {
    expect(validateForm({ ...good, date: '2026-01-01' }, NOW).errors.date).toMatch(/future/);
  });
});

describe('formatting and plan state', () => {
  it('formats rupees and labels', () => {
    expect(formatInr(1234567)).toContain('12,34,567');
    expect(titleCase('vendor-manager')).toBe('Vendor manager');
  });
  it('reduces events into UI state', () => {
    const working: AgentEvent = { type: 'working', task: 'budget', attempt: 1 };
    const running = applyEvents({ ...initialPlanState, status: 'running' }, [working]);
    expect(running.events).toHaveLength(1);
    expect(failIfUnfinished(running, 'lost')).toMatchObject({ status: 'error', message: 'lost' });
    const done = applyEvents(running, [
      { type: 'done', plan: validPlan(), status: 'approved', revisions: 2 },
    ]);
    expect(done).toMatchObject({ status: 'done', outcome: 'approved', revisions: 2 });
    expect(failIfUnfinished(done, 'lost').status).toBe('done');
    const failed = applyEvents(running, [{ type: 'error', message: 'bad' }]);
    expect(failed).toMatchObject({ status: 'error', message: 'bad' });
    expect(
      openConcerns([
        {
          type: 'exhausted',
          task: 'budget',
          issues: [
            { severity: 'error', field: 'budget.total', message: 'Total mismatch' },
            { severity: 'warning', field: 'budget.catering', message: 'Low catering' },
          ],
        },
        {
          type: 'cross-check',
          issues: [{ severity: 'error', field: 'checklist.venue', message: 'Missing venue task' }],
        },
      ]),
    ).toEqual(['Total mismatch', 'Missing venue task']);
  });
});

describe('csp and middleware', () => {
  it('builds strict nonce and hash CSP headers without unsafe-inline in production', () => {
    const prodNonce = buildCsp({ isDev: false, nonce: 'abc123' });
    expect(prodNonce).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(prodNonce).toContain("style-src 'self' 'nonce-abc123'");
    expect(prodNonce).not.toContain('unsafe-inline');

    const prodHash = buildCsp({ isDev: false, styleHash: 'hashval' });
    expect(prodHash).toContain("style-src 'self' 'sha256-hashval'");
    expect(prodHash).not.toContain('unsafe-inline');
    expect(prodHash).not.toContain('unsafe-eval');

    const dev = buildCsp({ isDev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain("'unsafe-inline'");

    const headers = securityHeaders(prodNonce);
    expect(headers.find((h) => h.key === 'X-Permitted-Cross-Domain-Policies')?.value).toBe('none');
  });

  it('attaches distinct per-request cryptographic nonces and CSP headers in middleware', () => {
    const first = middleware(new NextRequest('http://localhost/'));
    const second = middleware(new NextRequest('http://localhost/'));
    const csp = first.headers.get('Content-Security-Policy') ?? '';
    expect(csp).toContain("'nonce-");
    expect(csp).not.toContain('unsafe-inline');
    const firstNonce = first.headers.get('x-middleware-request-x-nonce');
    const secondNonce = second.headers.get('x-middleware-request-x-nonce');
    expect(firstNonce).toBeTruthy();
    expect(secondNonce).toBeTruthy();
    expect(firstNonce).not.toBe(secondNonce);
  });
});
