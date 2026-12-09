import { createGeminiProvider } from '@/llm/gemini';
import { createGeminiModel } from '@/llm/gemini-sdk';
import { createHeuristicProvider } from '@/llm/heuristic';
import type { LlmProvider } from '@/llm/provider';
import type { Env } from './env';

/** Selects Gemini when `GEMINI_API_KEY` is configured, or falls back to the offline heuristic planner. */
export function createProvider(env: Env, now: () => Date): LlmProvider {
  if (env.GEMINI_API_KEY === undefined) return createHeuristicProvider(now);
  return createGeminiProvider(createGeminiModel(env.GEMINI_API_KEY, env.GEMINI_MODEL));
}
