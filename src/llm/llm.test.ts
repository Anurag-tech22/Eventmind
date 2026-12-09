import type { GenerateContentRequest, SingleRequestOptions } from '@google/generative-ai';
import { describe, expect, it, vi } from 'vitest';
import { EVENT, NOW } from '@/test/fixtures';
import { validateBudget } from '@/validators/budget';
import { validateChecklist } from '@/validators/checklist';
import { hasErrors } from '@/validators/common';
import { validateCross } from '@/validators/cross';
import { validateSchedule } from '@/validators/schedule';
import { createGeminiProvider } from './gemini';
import { createGeminiModel } from './gemini-sdk';
import { createHeuristicProvider } from './heuristic';
import { createMockProvider } from './mock';
import type { LlmRequest } from './provider';
import { breakdownPrompt } from '@/agents/prompts';
import { eventInputSchema } from '@/schemas/event';
import { budgetSchema, checklistSchema, scheduleSchema } from '@/schemas/plan';

const getGenerativeModelMock = vi.fn(() => ({
  generateContent: vi.fn(),
}));
vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: vi.fn(() => ({
    getGenerativeModel: getGenerativeModelMock,
  })),
}));

function draft(
  task: 'schedule' | 'budget' | 'checklist',
  event: typeof EVENT,
  revise: boolean,
): LlmRequest {
  return {
    kind: 'draft',
    task,
    event,
    feedback: revise ? [{ severity: 'error', field: task, message: 'x' }] : [],
    previous: undefined,
    system: '',
    prompt: '',
  };
}

describe('heuristic provider', () => {
  const provider = createHeuristicProvider(() => NOW);
  const guests = [1, 20, 50, 100, 250, 1_000];
  const budgets = [20_000, 123_457, 500_000, 9_999_999];
  const types = ['Workshop', 'Wedding', 'Birthday', 'Annual Day'];

  it('produces plans that pass every exact validator and cross-check once reconciled', async () => {
    for (const g of guests) {
      for (const budget of budgets) {
        for (const eventType of types) {
          const event = { ...EVENT, guests: g, budget, eventType };
          const parse = async (
            task: 'schedule' | 'budget' | 'checklist',
            revise: boolean,
          ): Promise<unknown> => JSON.parse(await provider.complete(draft(task, event, revise)));
          const s = scheduleSchema.parse(await parse('schedule', false));
          const b = budgetSchema.parse(await parse('budget', true));
          const c = checklistSchema.parse(await parse('checklist', false));
          const errors = [
            ...validateSchedule(s, event, NOW),
            ...validateBudget(b, event),
            ...validateChecklist(c, event, NOW),
            ...validateCross({ schedule: s, budget: b, checklist: c }),
          ].filter((i) => i.severity === 'error');
          expect(errors, `type=${eventType} guests=${g} budget=${budget}`).toEqual([]);
        }
      }
    }
  });

  it('first budget draft can drift and the revision fixes it', async () => {
    const event = { ...EVENT, budget: 123_457 };
    const first = budgetSchema.parse(
      JSON.parse(await provider.complete(draft('budget', event, false))),
    );
    const second = budgetSchema.parse(
      JSON.parse(await provider.complete(draft('budget', event, true))),
    );
    expect(hasErrors(validateBudget(first, event))).toBe(true);
    expect(hasErrors(validateBudget(second, event))).toBe(false);
  });

  it('answers breakdown and critique requests', async () => {
    const base = { event: EVENT, system: '', prompt: breakdownPrompt(EVENT) };
    const breakdown: unknown = JSON.parse(await provider.complete({ ...base, kind: 'breakdown' }));
    expect(JSON.stringify(breakdown)).toContain('checklist');
    const critique: unknown = JSON.parse(
      await provider.complete({ ...base, kind: 'critique', task: 'budget', draft: {} }),
    );
    expect(critique).toEqual({ issues: [] });
  });
});

describe('gemini provider, sdk factory, and mock provider', () => {
  it('sends systemInstruction separately from user contents and forwards abort signal', async () => {
    let seenRequest: GenerateContentRequest | undefined;
    let seenOptions: SingleRequestOptions | undefined;
    const provider = createGeminiProvider({
      generateContent(input, options) {
        seenRequest = input;
        seenOptions = options;
        return Promise.resolve({ response: { text: () => '{"ok":true}' } });
      },
    });
    const controller = new AbortController();
    const text = await provider.complete(
      {
        kind: 'breakdown',
        event: EVENT,
        system: 'SYS',
        prompt: 'PROMPT',
      },
      controller.signal,
    );
    expect(text).toBe('{"ok":true}');
    expect(seenRequest).toEqual({
      systemInstruction: 'SYS',
      contents: [{ role: 'user', parts: [{ text: 'PROMPT' }] }],
    });
    expect(seenOptions).toEqual({ signal: controller.signal });
    expect(provider.name).toBe('gemini');
  });

  it('caches and configures JSON mode on the Gemini SDK model', () => {
    const first = createGeminiModel('key-alpha-1234', 'gemini-2.5-flash');
    const second = createGeminiModel('key-alpha-1234', 'gemini-2.5-flash');
    expect(first).toBe(second);
    expect(getGenerativeModelMock).toHaveBeenCalledWith({
      model: 'gemini-2.5-flash',
      generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
    });
    for (let i = 0; i < 9; i++) {
      createGeminiModel(`key-${i}-123456`, 'gemini-2.5-flash');
    }
  });

  it('records calls in the mock provider', async () => {
    const { provider, calls } = createMockProvider((_, index) => `call-${index}`);
    const request: LlmRequest = { kind: 'breakdown', event: EVENT, system: '', prompt: '' };
    expect(await provider.complete(request)).toBe('call-0');
    expect(calls).toHaveLength(1);
  });
});

describe('event schema', () => {
  it('rejects hostile or out-of-range input', () => {
    const bad = [
      { ...EVENT, eventType: '<script>alert(1)</script>' },
      { ...EVENT, eventType: 'x' },
      { ...EVENT, date: '2027-02-31' },
      { ...EVENT, date: 'tomorrow' },
      { ...EVENT, budget: 5 },
      { ...EVENT, budget: 1.5 },
      { ...EVENT, guests: 0 },
      { ...EVENT, guests: 999_999 },
      { ...EVENT, guests: Number.NaN },
    ];
    for (const input of bad) expect(eventInputSchema.safeParse(input).success).toBe(false);
    expect(eventInputSchema.safeParse(EVENT).success).toBe(true);
  });
});
