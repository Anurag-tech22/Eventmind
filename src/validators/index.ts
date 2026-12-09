import type { EventInput } from '@/schemas/event';
import type { TaggedOutput } from '@/agents/types';
import type { Issue } from '@/schemas/review';
import { validateBudget } from './budget';
import { validateChecklist } from './checklist';
import { validateSchedule } from './schedule';

/** Dispatches a tagged deliverable to its deterministic domain validator. */
export function validateOutput(tagged: TaggedOutput, event: EventInput, now: Date): Issue[] {
  switch (tagged.kind) {
    case 'schedule':
      return validateSchedule(tagged.output, event, now);
    case 'budget':
      return validateBudget(tagged.output, event);
    case 'checklist':
      return validateChecklist(tagged.output, event, now);
  }
}
