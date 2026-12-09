import type { Plan } from '@/schemas/plan';
import type { EventInput } from '@/schemas/event';
import { draftBudget, draftChecklist, draftSchedule } from '@/llm/heuristic';
import type { LlmRequest } from '@/llm/provider';
import type { RetryOptions } from '@/lib/resilience';
import type { AgentEvent } from '@/schemas/events';

export const NOW = new Date('2026-12-09T08:00:00Z');
export const FAST_RETRY: RetryOptions = { retries: 0, baseDelayMs: 0, timeoutMs: 1_000 };

export const EVENT: EventInput = {
  eventType: 'Annual Day',
  date: '2027-01-20',
  budget: 500_000,
  guests: 120,
};

export function validPlan(event: EventInput = EVENT): Plan {
  return {
    schedule: draftSchedule(event),
    budget: draftBudget(event, true),
    checklist: draftChecklist(event, NOW),
  };
}

export async function collect(generator: AsyncGenerator<AgentEvent>): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  for await (const event of generator) events.push(event);
  return events;
}

export function requestEvent(request: LlmRequest): EventInput {
  return request.event;
}
