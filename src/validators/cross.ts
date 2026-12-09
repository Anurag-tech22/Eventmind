import type { Category, Plan, ScheduleKind } from '@/schemas/plan';
import type { Issue } from '@/schemas/review';
import { errorIssue } from './common';

const RULES: readonly { trigger: ScheduleKind; category: Category }[] = [
  { trigger: 'meal', category: 'catering' },
  { trigger: 'entertainment', category: 'entertainment' },
  { trigger: 'setup', category: 'venue' },
];

/**
 * Cross-checks agreement between schedule, budget, and checklist:
 * 1. Every costed or staffed schedule slot needs a budget line and a checklist task.
 * 2. Every funded non-contingency budget category needs at least one checklist task.
 */
export function validateCross(plan: Plan): Issue[] {
  const issues: Issue[] = [];
  const seenFields = new Set<string>();
  const add = (field: string, message: string): void => {
    if (seenFields.has(field)) return;
    seenFields.add(field);
    issues.push(errorIssue(field, message));
  };

  for (const rule of RULES) {
    if (!plan.schedule.items.some((item) => item.kind === rule.trigger)) continue;
    const funded = plan.budget.items.some(
      (item) => item.category === rule.category && item.amount > 0,
    );
    if (!funded) {
      add(
        `budget.${rule.category}`,
        `The schedule has a ${rule.trigger} slot but the budget has no ${rule.category} line.`,
      );
    }
    if (!plan.checklist.tasks.some((task) => task.category === rule.category)) {
      add(
        `checklist.${rule.category}`,
        `The schedule has a ${rule.trigger} slot but the checklist has no ${rule.category} task.`,
      );
    }
  }

  for (const item of plan.budget.items) {
    if (item.category === 'contingency' || item.amount <= 0) continue;
    if (!plan.checklist.tasks.some((task) => task.category === item.category)) {
      add(
        `checklist.${item.category}`,
        `The budget allocates funds for ${item.category} but the checklist has no ${item.category} task.`,
      );
    }
  }

  return issues;
}
