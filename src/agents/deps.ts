import type { LlmRequest } from '@/llm/provider';
import { withRetry } from '@/lib/resilience';
import type { Result } from '@/lib/result';
import type { AgentDeps } from './types';

export function callLlm(deps: AgentDeps, request: LlmRequest): Promise<Result<string>> {
  return withRetry((signal) => deps.provider.complete(request, signal), deps.retry, deps.signal);
}
