import { parseJsonLoose } from '@/lib/json';
import type { EventInput } from '@/schemas/event';
import { TASK_KINDS } from '@/schemas/plan';
import { breakdownSchema, type Assignment } from '@/schemas/review';
import { defaultAssignments } from './assignments';
import { callLlm } from './deps';
import { breakdownPrompt, MASTERMIND_SYSTEM } from './prompts';
import type { AgentDeps } from './types';

/**
 * Asks the model to break the request into tasks. Falls back to the deterministic
 * breakdown if the model is unreachable or returns anything that is not exactly one
 * task per kind, so the pipeline never stalls on the planner.
 */
export async function runMastermind(deps: AgentDeps, event: EventInput): Promise<Assignment[]> {
  const fallback = defaultAssignments(event);
  const raw = await callLlm(deps, {
    kind: 'breakdown',
    event,
    system: MASTERMIND_SYSTEM,
    prompt: breakdownPrompt(event),
  });
  if (!raw.ok) return fallback;
  const json = parseJsonLoose(raw.value);
  if (!json.ok) return fallback;
  const checked = breakdownSchema.safeParse(json.value);
  if (!checked.success) return fallback;
  const byKind = new Map(checked.data.tasks.map((task) => [task.kind, task.instructions]));
  if (byKind.size !== TASK_KINDS.length) return fallback;
  return fallback.map((task) => ({
    ...task,
    instructions: byKind.get(task.kind) ?? task.instructions,
  }));
}
