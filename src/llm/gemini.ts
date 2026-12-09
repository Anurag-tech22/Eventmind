import type { GenerateContentRequest, SingleRequestOptions } from '@google/generative-ai';
import type { LlmProvider } from './provider';

/** The slice of the Gemini SDK model we depend on; keeps the provider testable. */
export interface GenerativeModelLike {
  generateContent(
    input: GenerateContentRequest,
    requestOptions?: SingleRequestOptions,
  ): Promise<{ response: { text(): string } }>;
}

/** Adapts a Gemini generative model to the uniform `LlmProvider` interface. */
export function createGeminiProvider(model: GenerativeModelLike): LlmProvider {
  return {
    name: 'gemini',
    async complete(request, signal) {
      const result = await model.generateContent(
        {
          systemInstruction: request.system,
          contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
        },
        signal === undefined ? undefined : { signal },
      );
      return result.response.text();
    },
  };
}
