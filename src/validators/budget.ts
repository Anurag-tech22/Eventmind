import { formatInr } from '@/lib/format';
import type { EventInput } from '@/schemas/event';
import type { Budget } from '@/schemas/plan';
import type { Issue } from '@/schemas/review';
import { errorIssue, warningIssue } from './common';

const MIN_CONTINGENCY_PERCENT = 5;
const MAX_CONTINGENCY_PERCENT = 10;
const MIN_BUDGET_PER_GUEST_INR = 150;
const MIN_CATERING_PER_GUEST_INR = 100;

/** Validates budget line-item sums, uniqueness, contingency bounds (5-10%), and guest ratios. */
export function validateBudget(budget: Budget, event: EventInput): Issue[] {
  const issues: Issue[] = [];
  const sum = budget.items.reduce((total, item) => total + item.amount, 0);

  if (budget.total !== event.budget) {
    issues.push(
      errorIssue(
        'budget.total',
        `Total ${formatInr(budget.total)} must equal the stated budget ${formatInr(event.budget)}.`,
      ),
    );
  }
  if (sum !== budget.total) {
    issues.push(
      errorIssue(
        'budget.items',
        `Line items sum to ${sum} but the total is ${budget.total} (difference ${budget.total - sum}).`,
      ),
    );
  }

  const seen = new Set<string>();
  budget.items.forEach((item, index) => {
    if (item.amount <= 0) {
      issues.push(
        errorIssue(`budget.items[${index}]`, `${item.category} must be a positive amount.`),
      );
    }
    if (seen.has(item.category)) {
      issues.push(errorIssue(`budget.items[${index}]`, `${item.category} appears more than once.`));
    }
    seen.add(item.category);
  });

  const contingency = budget.items.find((item) => item.category === 'contingency');
  if (contingency === undefined) {
    issues.push(errorIssue('budget.contingency', 'Add a contingency line of 5-10% of the total.'));
  } else if (
    contingency.amount * 100 < budget.total * MIN_CONTINGENCY_PERCENT ||
    contingency.amount * 100 > budget.total * MAX_CONTINGENCY_PERCENT
  ) {
    issues.push(
      errorIssue(
        'budget.contingency',
        `Contingency ${contingency.amount} must be between ${MIN_CONTINGENCY_PERCENT}% and ${MAX_CONTINGENCY_PERCENT}% of the total ${budget.total}.`,
      ),
    );
  }

  if (budget.total / event.guests < MIN_BUDGET_PER_GUEST_INR) {
    issues.push(
      warningIssue(
        'budget.total',
        `Budget is under ₹${MIN_BUDGET_PER_GUEST_INR} per guest; expect to cut scope.`,
      ),
    );
  }
  const catering = budget.items.find((item) => item.category === 'catering');
  if (catering !== undefined && catering.amount / event.guests < MIN_CATERING_PER_GUEST_INR) {
    issues.push(
      warningIssue(
        'budget.catering',
        `Catering is under ₹${MIN_CATERING_PER_GUEST_INR} per guest.`,
      ),
    );
  }
  return issues;
}
