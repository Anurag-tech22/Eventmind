import type { TaskKind } from '@/schemas/plan';
import type { Issue } from '@/schemas/review';

/** Builds a blocking validation error issue targeting a specific output field. */
export function errorIssue(field: string, message: string): Issue {
  return { severity: 'error', field, message };
}

/** Builds a non-blocking advisory warning issue targeting a specific output field. */
export function warningIssue(field: string, message: string): Issue {
  return { severity: 'warning', field, message };
}

/** Returns true if any validation issue in the list has `error` severity. */
export function hasErrors(issues: readonly Issue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}

/** Maps an issue field such as "budget.items" to the task that must fix it. */
export function taskKindOfField(field: string): TaskKind | null {
  if (field.startsWith('schedule')) return 'schedule';
  if (field.startsWith('budget')) return 'budget';
  if (field.startsWith('checklist')) return 'checklist';
  return null;
}
