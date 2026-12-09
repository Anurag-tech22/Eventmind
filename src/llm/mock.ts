import type { LlmProvider, LlmRequest } from './provider';

export type MockHandler = (
  request: LlmRequest,
  callIndex: number,
  signal?: AbortSignal,
) => string | Promise<string>;

/** Scriptable provider for tests. Throw from the handler to simulate outages. */
export function createMockProvider(handler: MockHandler): {
  provider: LlmProvider;
  calls: LlmRequest[];
} {
  const calls: LlmRequest[] = [];
  const provider: LlmProvider = {
    name: 'mock',
    async complete(request, signal) {
      calls.push(request);
      return handler(request, calls.length - 1, signal);
    },
  };
  return { provider, calls };
}
