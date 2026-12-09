import { isPastDate } from '@/lib/dates';
import type { EventInput } from '@/schemas/event';
import type { Checklist } from '@/schemas/plan';
import type { Issue } from '@/schemas/review';
import { errorIssue } from './common';

const SMALL_EVENT_GUEST_LIMIT = 50;
const MEDIUM_EVENT_GUEST_LIMIT = 200;
const SEATING_TASK_GUEST_THRESHOLD = 100;
const SECURITY_TASK_GUEST_THRESHOLD = 300;
const SMALL_EVENT_MIN_TASKS = 6;
const MEDIUM_EVENT_MIN_TASKS = 10;
const LARGE_EVENT_MIN_TASKS = 14;

/** Returns the required minimum checklist task count for the given guest headcount. */
export function minimumTasks(guests: number): number {
  if (guests < SMALL_EVENT_GUEST_LIMIT) return SMALL_EVENT_MIN_TASKS;
  if (guests < MEDIUM_EVENT_GUEST_LIMIT) return MEDIUM_EVENT_MIN_TASKS;
  return LARGE_EVENT_MIN_TASKS;
}

/** Validates checklist task uniqueness, date bounds, minimum count, and headcount-gated tasks. */
export function validateChecklist(checklist: Checklist, event: EventInput, now: Date): Issue[] {
  const issues: Issue[] = [];
  const titles = new Set<string>();

  checklist.tasks.forEach((task, index) => {
    const field = `checklist.tasks[${index}]`;
    const key = task.title.trim().toLowerCase();
    if (titles.has(key)) issues.push(errorIssue(field, `Duplicate task "${task.title}".`));
    titles.add(key);
    if (task.dueDate > event.date) {
      issues.push(errorIssue(field, `"${task.title}" is due after the event date.`));
    }
    if (isPastDate(task.dueDate, now)) {
      issues.push(errorIssue(field, `"${task.title}" has a due date in the past.`));
    }
  });

  const needed = minimumTasks(event.guests);
  if (checklist.tasks.length < needed) {
    issues.push(
      errorIssue(
        'checklist.tasks',
        `${event.guests} guests need at least ${needed} tasks; found ${checklist.tasks.length}.`,
      ),
    );
  }
  const has = (pattern: RegExp): boolean =>
    checklist.tasks.some((task) => pattern.test(task.title));
  if (
    event.guests >= SMALL_EVENT_GUEST_LIMIT &&
    !checklist.tasks.some((task) => task.category === 'catering')
  ) {
    issues.push(errorIssue('checklist.catering', 'Add a catering task for 50+ guests.'));
  }
  if (event.guests >= SEATING_TASK_GUEST_THRESHOLD && !has(/seat/i)) {
    issues.push(errorIssue('checklist.seating', 'Add a seating plan task for 100+ guests.'));
  }
  if (event.guests >= SECURITY_TASK_GUEST_THRESHOLD && !has(/security|safety|crowd/i)) {
    issues.push(errorIssue('checklist.security', 'Add a security/crowd task for 300+ guests.'));
  }
  return issues;
}
