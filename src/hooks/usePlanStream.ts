'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { applyEvents, failIfUnfinished, initialPlanState, type PlanState } from '@/lib/plan-state';
import { parseSseBuffer } from '@/lib/sse';
import type { EventInput } from '@/schemas/event';
import type { AgentEvent } from '@/schemas/events';

const errorBodySchema = z.object({ error: z.string() });

async function readErrorMessage(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = errorBodySchema.safeParse(body);
  return parsed.success ? parsed.data.error : 'The planner could not start. Please try again.';
}

async function consumeSseStream(
  body: ReadableStream<Uint8Array>,
  onEvents: (events: readonly AgentEvent[]) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let chunk = await reader.read();
  while (!chunk.done) {
    buffer += decoder.decode(chunk.value, { stream: true });
    const parsed = parseSseBuffer(buffer);
    buffer = parsed.rest;
    if (parsed.events.length > 0) onEvents(parsed.events);
    chunk = await reader.read();
  }
  buffer += decoder.decode();
  if (buffer.length > 0) {
    const trailing = parseSseBuffer(buffer);
    if (trailing.events.length > 0) onEvents(trailing.events);
  }
}

/** Streams `/api/plan` SSE events into React state with cooperative cancellation support. */
export function usePlanStream(): {
  state: PlanState;
  start: (input: EventInput) => Promise<void>;
  cancel: () => void;
} {
  const [state, setState] = useState<PlanState>(initialPlanState);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const cancel = useCallback((): void => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState((prev) => failIfUnfinished(prev, 'Planning cancelled.'));
  }, []);

  const start = useCallback(async (input: EventInput): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ ...initialPlanState, status: 'running' });

    try {
      const response = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, tzOffsetMinutes: new Date().getTimezoneOffset() }),
        signal: controller.signal,
      });
      if (!response.ok || response.body === null) {
        const message = await readErrorMessage(response);
        if (!controller.signal.aborted) {
          setState({ ...initialPlanState, status: 'error', message });
        }
        return;
      }
      await consumeSseStream(response.body, (events) => {
        setState((prev) => applyEvents(prev, events));
      });
      setState((prev) => failIfUnfinished(prev, 'The planner stopped before finishing.'));
    } catch {
      if (controller.signal.aborted) return;
      setState((prev) => failIfUnfinished(prev, 'Connection lost. Please try again.'));
    }
  }, []);

  return { state, start, cancel };
}
