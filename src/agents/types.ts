import type { LlmProvider } from '@/llm/provider';
import type { RetryOptions } from '@/lib/resilience';
import type { Budget, Checklist, Schedule } from '@/schemas/plan';

export type TaggedOutput =
  | { readonly kind: 'schedule'; readonly output: Schedule }
  | { readonly kind: 'budget'; readonly output: Budget }
  | { readonly kind: 'checklist'; readonly output: Checklist };

export interface AgentDeps {
  readonly provider: LlmProvider;
  readonly now: () => Date;
  readonly retry: RetryOptions;
  readonly signal?: AbortSignal;
}
