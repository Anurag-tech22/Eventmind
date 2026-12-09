// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatSse } from '@/lib/sse';
import type { AgentEvent } from '@/schemas/events';
import { EVENT, validPlan } from '@/test/fixtures';
import { usePlanStream } from './usePlanStream';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function sse(events: AgentEvent[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(formatSse(event)));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

const done: AgentEvent = { type: 'done', plan: validPlan(), status: 'approved', revisions: 1 };

describe('usePlanStream', () => {
  it('streams events into state and finishes with a plan', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(sse([{ type: 'working', task: 'budget', attempt: 1 }, done])),
    );
    const { result } = renderHook(() => usePlanStream());
    await act(async () => {
      await result.current.start(EVENT);
    });
    expect(result.current.state).toMatchObject({
      status: 'done',
      outcome: 'approved',
      revisions: 1,
    });
    expect(result.current.state.events).toHaveLength(2);
  });

  it('shows the server error message for rejected requests', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ error: 'Too many requests.' }, { status: 429 })),
    );
    const { result } = renderHook(() => usePlanStream());
    await act(async () => {
      await result.current.start(EVENT);
    });
    expect(result.current.state).toMatchObject({ status: 'error', message: 'Too many requests.' });
  });

  it('falls back to a generic message when the error body is unreadable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 502 })));
    const { result } = renderHook(() => usePlanStream());
    await act(async () => {
      await result.current.start(EVENT);
    });
    expect(result.current.state.message).toMatch(/could not start/);
  });

  it('reports a stream that ends early and a lost connection', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(sse([{ type: 'working', task: 'budget', attempt: 1 }])),
    );
    const { result } = renderHook(() => usePlanStream());
    await act(async () => {
      await result.current.start(EVENT);
    });
    expect(result.current.state.message).toMatch(/stopped before finishing/);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    await act(async () => {
      await result.current.start(EVENT);
    });
    expect(result.current.state.message).toMatch(/Connection lost/);
  });

  it('handles chunked UTF-8 frames split mid-character and mid-JSON', async () => {
    const frameBytes = new TextEncoder().encode(
      formatSse({
        type: 'error',
        message: 'Budget ₹1,000 error',
      }),
    );
    const splitAt = frameBytes.indexOf(0xe2) + 1;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(frameBytes.slice(0, splitAt));
        controller.enqueue(frameBytes.slice(splitAt));
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    const { result } = renderHook(() => usePlanStream());
    await act(async () => {
      await result.current.start(EVENT);
    });
    expect(result.current.state).toMatchObject({ status: 'error', message: 'Budget ₹1,000 error' });
  });

  it('supports manual cancellation mid-stream', async () => {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => usePlanStream());
    act(() => {
      void result.current.start(EVENT);
    });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    act(() => {
      result.current.cancel();
    });
    expect(result.current.state).toMatchObject({ status: 'error', message: 'Planning cancelled.' });
  });

  it('aborts the request on unmount without updating state', async () => {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { result, unmount } = renderHook(() => usePlanStream());
    act(() => {
      void result.current.start(EVENT);
    });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    unmount();
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });
});
