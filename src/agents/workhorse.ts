import { parseJsonLoose } from '@/lib/json';
import { toIsoDate } from '@/lib/dates';
import { err, ok, type Result } from '@/lib/result';
import type { EventInput } from '@/schemas/event';
import { budgetSchema, checklistSchema, scheduleSchema, type TaskKind } from '@/schemas/plan';
import type { Assignment, Issue } from '@/schemas/review';
import type { z } from 'zod';
import { callLlm } from './deps';
import { draftPrompt, WORKHORSE_SYSTEM } from './prompts';
import type { AgentDeps, TaggedOutput } from './types';

export interface WorkhorseFailure {
  /** Fatal failures (model unreachable) end the run; others are sent back as feedback. */
  readonly fatal: boolean;
  readonly message: string;
}

function describeZodError(error: z.ZodError): string {
  const details = error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`);
  return `Output did not match the required shape (${details.join('; ')}).`;
}

function parseOutput(kind: TaskKind, raw: unknown): Result<TaggedOutput, WorkhorseFailure> {
  const fail = (error: z.ZodError): Result<never, WorkhorseFailure> =>
    err({ fatal: false, message: describeZodError(error) });
  switch (kind) {
    case 'schedule': {
      const parsed = scheduleSchema.safeParse(raw);
      return parsed.success ? ok({ kind, output: parsed.data }) : fail(parsed.error);
    }
    case 'budget': {
      const parsed = budgetSchema.safeParse(raw);
      return parsed.success ? ok({ kind, output: parsed.data }) : fail(parsed.error);
    }
    case 'checklist': {
      const parsed = checklistSchema.safeParse(raw);
      return parsed.success ? ok({ kind, output: parsed.data }) : fail(parsed.error);
    }
  }
}

export async function runWorkhorse(
  deps: AgentDeps,
  assignment: Assignment,
  event: EventInput,
  feedback: readonly Issue[],
  previous: TaggedOutput | undefined,
): Promise<Result<TaggedOutput, WorkhorseFailure>> {
  const previousDraft = previous?.output;
  const raw = await callLlm(deps, {
    kind: 'draft',
    task: assignment.kind,
    event,
    feedback,
    previous: previousDraft,
    system: WORKHORSE_SYSTEM,
    prompt: draftPrompt(
      assignment.kind,
      assignment.instructions,
      event,
      toIsoDate(deps.now()),
      feedback,
      previousDraft,
    ),
  });
  if (!raw.ok) return err({ fatal: true, message: 'The AI model could not be reached.' });
  const json = parseJsonLoose(raw.value);
  if (!json.ok) return err({ fatal: false, message: json.error });
  return parseOutput(assignment.kind, json.value);
}
