import type { EventInput } from '@/schemas/event';
import { TASK_KINDS, type TaskKind } from '@/schemas/plan';
import type { Assignment } from '@/schemas/review';

/** Categorizes event scale by guest count for instruction tailoring. */
export function guestTier(guests: number): 'small' | 'medium' | 'large' {
  if (guests < 50) return 'small';
  return guests < 200 ? 'medium' : 'large';
}

/** Generates fallback task instructions for a single deliverable kind. */
export function defaultInstructions(kind: TaskKind, event: EventInput): string {
  switch (kind) {
    case 'schedule':
      return `Create a run-of-show for the ${event.eventType} on ${event.date} for ${event.guests} guests: setup, arrival, program, meal, entertainment, teardown. No overlapping slots; setup ends before arrival; teardown starts after the last item; keep departure inside the final program or teardown rather than labeling departure as arrival.`;
    case 'budget':
      return `Split exactly INR ${event.budget} across venue, catering, decor, entertainment, logistics, staffing, marketing and contingency (5-10% of the total). Line items must sum to the total.`;
    case 'checklist':
      return `List owner-assigned tasks due between today and ${event.date} for a ${guestTier(event.guests)} event of ${event.guests} guests. No duplicates; include catering, seating and safety tasks where the guest count requires them.`;
  }
}

/** Builds deterministic fallback assignments across all three planning domains. */
export function defaultAssignments(event: EventInput): Assignment[] {
  return TASK_KINDS.map((kind) => ({
    id: `task-${kind}`,
    kind,
    assignee: 'workhorse',
    instructions: defaultInstructions(kind, event),
  }));
}
