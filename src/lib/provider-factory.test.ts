import { describe, expect, it } from 'vitest';
import { NOW } from '@/test/fixtures';
import { loadEnv } from './env';
import { createProvider } from './provider-factory';

describe('createProvider', () => {
  it('uses the offline planner without an API key and Gemini with one', () => {
    expect(createProvider(loadEnv({}), () => NOW).name).toBe('offline-planner');
    expect(createProvider(loadEnv({ GEMINI_API_KEY: 'abcdefghijklmnop' }), () => NOW).name).toBe(
      'gemini',
    );
  });
});
