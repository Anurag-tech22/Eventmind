import { createHash } from 'node:crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import type { GenerativeModelLike } from './gemini';

const MAX_CACHED_MODELS = 8;
const DEFAULT_TEMPERATURE = 0.4;
const modelCache = new Map<string, GenerativeModelLike>();

/** Returns a cached Gemini SDK model configured for strict JSON responses without keeping plaintext keys in map keys. */
export function createGeminiModel(apiKey: string, modelName: string): GenerativeModelLike {
  const cacheKey = createHash('sha256').update(`${apiKey}\0${modelName}`).digest('hex');
  const cached = modelCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const client = new GoogleGenerativeAI(apiKey);
  const model = client.getGenerativeModel({
    model: modelName,
    generationConfig: { responseMimeType: 'application/json', temperature: DEFAULT_TEMPERATURE },
  });
  if (modelCache.size >= MAX_CACHED_MODELS) modelCache.clear();
  modelCache.set(cacheKey, model);
  return model;
}
