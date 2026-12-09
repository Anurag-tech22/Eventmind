import type { EventInput } from '@/schemas/event';
import type { TaskKind } from '@/schemas/plan';
import type { Issue } from '@/schemas/review';

interface Common {
  readonly event: EventInput;
  readonly system: string;
  readonly prompt: string;
}

export type LlmRequest =
  | (Common & { readonly kind: 'breakdown' })
  | (Common & {
      readonly kind: 'draft';
      readonly task: TaskKind;
      readonly feedback: readonly Issue[];
      readonly previous: unknown;
    })
  | (Common & { readonly kind: 'critique'; readonly task: TaskKind; readonly draft: unknown });

export interface LlmProvider {
  readonly name: string;
  /** Resolves with raw model text, expected to be JSON. */
  complete(request: LlmRequest, signal?: AbortSignal): Promise<string>;
}
