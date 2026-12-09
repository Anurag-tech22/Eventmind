'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';
import { usePlanStream } from '@/hooks/usePlanStream';
import { openConcerns } from '@/lib/plan-state';
import type { EventInput } from '@/schemas/event';
import { EventForm } from './EventForm';
import { PlanView } from './PlanView';

/** Coordinates form submission, live SSE status announcements, error focus, and plan display. */
export function PlannerApp(): ReactElement {
  const { state, start, cancel } = usePlanStream();
  const [lastInput, setLastInput] = useState<EventInput | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const errorRef = useRef<HTMLParagraphElement | null>(null);
  const concerns = openConcerns(state.events);

  useEffect(() => {
    if (state.status === 'done') headingRef.current?.focus();
    else if (state.status === 'error') errorRef.current?.focus();
  }, [state.status]);

  return (
    <>
      <EventForm
        disabled={state.status === 'running'}
        onCancel={cancel}
        onSubmit={(input) => {
          setLastInput(input);
          void start(input);
        }}
      />
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {state.status === 'running' ? 'Planning your event…' : ''}
        {state.status === 'done' ? 'Your event plan is ready.' : ''}
      </p>
      {state.status === 'error' && state.message !== null && (
        <p ref={errorRef} tabIndex={-1} className="card banner err" role="alert">
          {state.message}
        </p>
      )}
      {state.plan !== null && (
        <PlanView
          plan={state.plan}
          outcome={state.outcome}
          headingRef={headingRef}
          event={lastInput}
          concerns={concerns}
        />
      )}
    </>
  );
}
