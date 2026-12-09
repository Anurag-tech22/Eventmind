import { parseJsonLoose } from '@/lib/json';
import type { EventInput } from '@/schemas/event';
import { critiqueSchema, type Issue } from '@/schemas/review';
import { validateOutput } from '@/validators';
import { hasErrors, warningIssue } from '@/validators/common';
import { callLlm } from './deps';
import { ADVOCATE_SYSTEM, critiquePrompt } from './prompts';
import type { AgentDeps, TaggedOutput } from './types';

/**
 * Deterministic validators run first (they are exact and free). Only a draft that
 * passes them is sent to the model for a qualitative critique.
 */
export async function reviewDraft(
  deps: AgentDeps,
  tagged: TaggedOutput,
  event: EventInput,
): Promise<Issue[]> {
  const deterministic = validateOutput(tagged, event, deps.now());
  if (hasErrors(deterministic)) return deterministic;

  const raw = await callLlm(deps, {
    kind: 'critique',
    task: tagged.kind,
    event,
    draft: tagged.output,
    system: ADVOCATE_SYSTEM,
    prompt: critiquePrompt(tagged.kind, event, tagged.output),
  });
  if (!raw.ok) {
    return [
      ...deterministic,
      warningIssue(tagged.kind, 'AI critique unavailable; exact checks only.'),
    ];
  }
  const json = parseJsonLoose(raw.value);
  const checked = critiqueSchema.safeParse(json.ok ? json.value : undefined);
  if (!checked.success) {
    return [
      ...deterministic,
      warningIssue(tagged.kind, 'AI critique unreadable; exact checks only.'),
    ];
  }
  return [...deterministic, ...checked.data.issues];
}
