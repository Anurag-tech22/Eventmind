import type { AgentEvent } from '@/schemas/events';
import type { Issue } from '@/schemas/review';

export type AgentLabel = 'Mastermind' | 'Workhorse' | "Devil's Advocate" | 'System';

export interface TimelineEntry {
  readonly agent: AgentLabel;
  readonly text: string;
  readonly tone: 'info' | 'good' | 'bad';
  readonly issues: readonly Issue[];
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

export function describeEvent(event: AgentEvent): TimelineEntry {
  switch (event.type) {
    case 'assignments':
      return {
        agent: 'Mastermind',
        tone: 'info',
        issues: [],
        text: `Split the request into ${plural(event.tasks.length, 'task')} for the Workhorse (engine: ${event.provider}).`,
      };
    case 'working':
      return {
        agent: 'Workhorse',
        tone: 'info',
        issues: [],
        text:
          event.attempt === 1
            ? `Drafting the ${event.task}.`
            : `Revising the ${event.task} (revision ${event.attempt - 1}).`,
      };
    case 'reviewing':
      return {
        agent: "Devil's Advocate",
        tone: 'info',
        issues: [],
        text: `Checking the ${event.task} for mistakes.`,
      };
    case 'rejected':
      return {
        agent: "Devil's Advocate",
        tone: 'bad',
        issues: event.issues,
        text: `Sent the ${event.task} back: ${plural(event.issues.length, 'problem')} found.`,
      };
    case 'approved':
      return {
        agent: "Devil's Advocate",
        tone: 'good',
        issues: event.warnings,
        text:
          event.warnings.length === 0
            ? `Approved the ${event.task}.`
            : `Approved the ${event.task} with ${plural(event.warnings.length, 'warning')}.`,
      };
    case 'exhausted':
      return {
        agent: "Devil's Advocate",
        tone: 'bad',
        issues: event.issues,
        text: `Revision limit reached; the ${event.task} still has open problems.`,
      };
    case 'cross-check':
      return {
        agent: "Devil's Advocate",
        tone: event.issues.length === 0 ? 'good' : 'bad',
        issues: event.issues,
        text:
          event.issues.length === 0
            ? 'Cross-check passed: schedule, budget and checklist agree.'
            : `Cross-check found ${plural(event.issues.length, 'inconsistency')}.`,
      };
    case 'done':
      return { agent: 'Mastermind', tone: 'good', issues: [], text: 'Plan assembled.' };
    case 'error':
      return { agent: 'System', tone: 'bad', issues: [], text: event.message };
  }
}
