'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlanStream } from '@/hooks/usePlanStream';
import type { EventInput } from '@/schemas/event';
import { AgentTimeline } from './AgentTimeline';
import { EventForm } from './EventForm';
import { PlanView } from './PlanView';

export function PlannerApp() {
  const { state, start, cancel } = usePlanStream();
  const [lastInput, setLastInput] = useState<EventInput | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const errorRef = useRef<HTMLParagraphElement | null>(null);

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
      {state.status === 'error' && state.message !== null && (
        <p ref={errorRef} tabIndex={-1} className="card banner err" role="alert">
          {state.message}
        </p>
      )}
      <AgentTimeline state={state} />
      {state.plan !== null && (
        <PlanView
          plan={state.plan}
          outcome={state.outcome}
          headingRef={headingRef}
          event={lastInput}
        />
      )}
    </>
  );
}
