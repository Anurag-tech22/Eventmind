import { isPastDate, toMinutes } from '@/lib/dates';
import type { EventInput } from '@/schemas/event';
import type { Schedule } from '@/schemas/plan';
import type { Issue } from '@/schemas/review';
import { errorIssue, warningIssue } from './common';

const MIN_EVENT_DURATION_MINUTES = 60;

/** Validates event date currency, non-overlapping slots, setup/teardown ordering, and event duration. */
export function validateSchedule(schedule: Schedule, event: EventInput, now: Date): Issue[] {
  const issues: Issue[] = [];
  if (isPastDate(event.date, now)) {
    issues.push(errorIssue('date', 'The event date is in the past. Choose today or later.'));
  }

  const slots = schedule.items.map((item, index) => ({
    item,
    field: `schedule.items[${index}]`,
    start: toMinutes(item.start),
    end: toMinutes(item.end),
  }));

  for (const slot of slots) {
    if (slot.end <= slot.start) {
      issues.push(errorIssue(slot.field, `"${slot.item.title}" must end after it starts.`));
    }
  }

  const sorted = [...slots].sort((a, b) => a.start - b.start);
  sorted.slice(1).forEach((current, index) => {
    const previous = sorted[index];
    if (previous !== undefined && current.start < previous.end) {
      issues.push(
        errorIssue(
          current.field,
          `"${current.item.title}" overlaps "${previous.item.title}". Slots must not overlap.`,
        ),
      );
    }
  });

  const setup = slots.filter((slot) => slot.item.kind === 'setup');
  const teardown = slots.filter((slot) => slot.item.kind === 'teardown');
  const main = slots.filter((slot) => slot.item.kind !== 'setup' && slot.item.kind !== 'teardown');

  if (setup.length === 0) issues.push(errorIssue('schedule.setup', 'Add a setup slot.'));
  if (teardown.length === 0) issues.push(errorIssue('schedule.teardown', 'Add a teardown slot.'));
  if (main.length === 0) {
    issues.push(errorIssue('schedule.items', 'Add arrival, program, meal or entertainment slots.'));
    return issues;
  }

  const firstStart = Math.min(...main.map((slot) => slot.start));
  const lastEnd = Math.max(...main.map((slot) => slot.end));
  for (const slot of setup) {
    if (slot.end > firstStart) {
      issues.push(errorIssue(slot.field, 'Setup must finish before the event starts.'));
    }
  }
  for (const slot of teardown) {
    if (slot.start < lastEnd) {
      issues.push(errorIssue(slot.field, 'Teardown must start after the event ends.'));
    }
  }
  if (lastEnd - firstStart < MIN_EVENT_DURATION_MINUTES) {
    issues.push(warningIssue('schedule.items', 'The event runs for less than an hour.'));
  }
  return issues;
}
