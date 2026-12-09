import type { AgentEvent } from '@/schemas/events';
import type { Plan } from '@/schemas/plan';

const MAX_OPEN_CONCERNS = 4;

/** Client-side UI state synchronized with the `/api/plan` SSE event stream. */
export interface PlanState {
  readonly status: 'idle' | 'running' | 'done' | 'error';
  readonly events: readonly AgentEvent[];
  readonly plan: Plan | null;
  readonly outcome: 'approved' | 'needs-attention' | null;
  readonly revisions: number;
  readonly message: string | null;
}

/** Initial idle planner state before a user submits a request. */
export const initialPlanState: PlanState = {
  status: 'idle',
  events: [],
  plan: null,
  outcome: null,
  revisions: 0,
  message: null,
};

function applyEvent(state: PlanState, event: AgentEvent): PlanState {
  const events = [...state.events, event];
  switch (event.type) {
    case 'done':
      return {
        ...state,
        events,
        status: 'done',
        plan: event.plan,
        outcome: event.status,
        revisions: event.revisions,
      };
    case 'error':
      return { ...state, events, status: 'error', message: event.message };
    default:
      return { ...state, events };
  }
}

/** Applies a batch of streamed `AgentEvent` updates to the current planner state. */
export function applyEvents(state: PlanState, events: readonly AgentEvent[]): PlanState {
  return events.reduce(applyEvent, state);
}

/** Transitions an active `running` plan state to `error` when interrupted or closed early. */
export function failIfUnfinished(state: PlanState, message: string): PlanState {
  return state.status === 'running' ? { ...state, status: 'error', message } : state;
}

/** Collects unique unresolved error messages from exhausted tasks and the final cross-check. */
export function openConcerns(events: readonly AgentEvent[]): string[] {
  const seen = new Set<string>();
  const addErrors = (issues: readonly { severity: string; message: string }[]): void => {
    for (const issue of issues) {
      if (issue.severity === 'error') seen.add(issue.message);
    }
  };
  for (const event of events) {
    if (event.type === 'exhausted') addErrors(event.issues);
  }
  const lastCrossCheck = [...events].reverse().find((event) => event.type === 'cross-check');
  if (lastCrossCheck?.type === 'cross-check') addErrors(lastCrossCheck.issues);
  return [...seen].slice(0, MAX_OPEN_CONCERNS);
}
