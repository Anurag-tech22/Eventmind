import { GoogleGenerativeAI } from '@google/generative-ai';
import type { GenerativeModelLike } from './gemini';

const modelCache = new Map<string, GenerativeModelLike>();

export function createGeminiModel(apiKey: string, modelName: string): GenerativeModelLike {
  const cacheKey = `${apiKey}\0${modelName}`;
  const cached = modelCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const client = new GoogleGenerativeAI(apiKey);
  const model = client.getGenerativeModel({
    model: modelName,
    generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
  });
  if (modelCache.size >= 8) modelCache.clear();
  modelCache.set(cacheKey, model);
  return model;
}
