import { describe, expect, it } from 'vitest';
import {
  createHeuristicProvider,
  draftBudget,
  draftChecklist,
  draftSchedule,
} from '@/llm/heuristic';
import { createMockProvider, type MockHandler } from '@/llm/mock';
import type { AgentEvent } from '@/schemas/events';
import { collect, EVENT, FAST_RETRY, NOW } from '@/test/fixtures';
import { defaultAssignments, guestTier } from './assignments';
import { runMastermind } from './mastermind';
import { planEvent } from './orchestrator';
import type { AgentDeps } from './types';

const json = (value: unknown): string => JSON.stringify(value);
const kinds = (events: AgentEvent[]): string[] =>
  events.map((e) => ('task' in e ? `${e.type}:${e.task}` : e.type));

/** Valid output for every request, with per-test overrides. */
function handler(
  overrides: (request: Parameters<MockHandler>[0], index: number) => string | undefined = () =>
    undefined,
): MockHandler {
  return (request, index) => {
    const override = overrides(request, index);
    if (override !== undefined) return override;
    switch (request.kind) {
      case 'breakdown':
        return 'not json at all';
      case 'critique':
        return json({ issues: [] });
      case 'draft':
        if (request.task === 'schedule') return json(draftSchedule(EVENT));
        if (request.task === 'budget') return json(draftBudget(EVENT, true));
        return json(draftChecklist(EVENT, NOW));
    }
  };
}

const run = (provider: AgentDeps['provider'], maxRevisions = 3): Promise<AgentEvent[]> =>
  collect(planEvent(EVENT, { provider, now: () => NOW, retry: FAST_RETRY, maxRevisions }));

describe('Mastermind', () => {
  const deps = (provider: AgentDeps['provider']): AgentDeps => ({
    provider,
    now: () => NOW,
    retry: FAST_RETRY,
  });
  it('uses a valid model breakdown', async () => {
    const tasks = defaultAssignments(EVENT).map(({ kind }) => ({
      kind,
      instructions: `custom ${kind}`,
    }));
    const { provider } = createMockProvider(() => json({ tasks }));
    const result = await runMastermind(deps(provider), EVENT);
    expect(result.map((t) => t.instructions)).toEqual([
      'custom schedule',
      'custom budget',
      'custom checklist',
    ]);
  });
  it('falls back on malformed, wrong-shape, duplicate-kind, or failed responses', async () => {
    const fallback = defaultAssignments(EVENT);
    const dup = { tasks: [1, 2, 3].map(() => ({ kind: 'budget', instructions: 'x' })) };
    for (const reply of ['garbage', json({ tasks: [] }), json(dup)]) {
      const { provider } = createMockProvider(() => reply);
      expect(await runMastermind(deps(provider), EVENT)).toEqual(fallback);
    }
    const failing = createMockProvider(() => {
      throw new Error('down');
    });
    expect(await runMastermind(deps(failing.provider), EVENT)).toEqual(fallback);
    expect(guestTier(10)).toBe('small');
    expect(guestTier(100)).toBe('medium');
    expect(guestTier(900)).toBe('large');
  });
});

describe('planEvent', () => {
  it('approves a clean plan in one pass', async () => {
    const events = await run(createMockProvider(handler()).provider);
    const done = events.at(-1);
    expect(done?.type).toBe('done');
    if (done?.type === 'done') {
      expect(done.status).toBe('approved');
      expect(done.revisions).toBe(0);
    }
    expect(kinds(events)).toContain('cross-check');
  });

  it('sends a bad budget back, then approves the revision (offline planner)', async () => {
    const odd = { ...EVENT, budget: 123_457 };
    const events = await collect(
      planEvent(odd, {
        provider: createHeuristicProvider(() => NOW),
        now: () => NOW,
        retry: FAST_RETRY,
      }),
    );
    expect(kinds(events)).toEqual(expect.arrayContaining(['rejected:budget', 'approved:budget']));
    const done = events.at(-1);
    expect(done).toMatchObject({ type: 'done', status: 'approved', revisions: 1 });
  });

  it('stops after the maximum revisions and flags the plan', async () => {
    const bad = { total: EVENT.budget, items: [{ category: 'venue', amount: 1, note: '' }] };
    const events = await run(
      createMockProvider(
        handler((r) => (r.kind === 'draft' && r.task === 'budget' ? json(bad) : undefined)),
      ).provider,
      2,
    );
    expect(events.filter((e) => e.type === 'working' && e.task === 'budget')).toHaveLength(3);
    expect(kinds(events)).toContain('exhausted:budget');
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'needs-attention' });
  });

  it('repairs fenced JSON and retries after unparsable or off-schema output', async () => {
    let checklistCalls = 0;
    const provider = createMockProvider(
      handler((r) => {
        if (r.kind !== 'draft') return undefined;
        if (r.task === 'schedule') return '```json\n' + json(draftSchedule(EVENT)) + '\n```';
        if (r.task === 'checklist') {
          checklistCalls += 1;
          if (checklistCalls === 1) return 'sorry, I cannot do that';
          if (checklistCalls === 2) return json({ tasks: 'nope' });
        }
        return undefined;
      }),
    ).provider;
    const events = await run(provider);
    expect(kinds(events).filter((k) => k === 'rejected:checklist')).toHaveLength(2);
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'approved', revisions: 2 });
  });

  it('rejects on an AI critique error, then approves', async () => {
    let critiques = 0;
    const provider = createMockProvider(
      handler((r) => {
        if (r.kind !== 'critique' || r.task !== 'schedule') return undefined;
        critiques += 1;
        return critiques === 1
          ? json({
              issues: [{ severity: 'error', field: 'schedule.items', message: 'Add a buffer.' }],
            })
          : undefined;
      }),
    ).provider;
    const events = await run(provider);
    expect(kinds(events)).toContain('rejected:schedule');
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'approved' });
  });

  it('keeps going with a warning when the AI critique is unavailable or unreadable', async () => {
    for (const critique of ['throw', 'gibberish']) {
      const provider = createMockProvider(
        handler((r) => {
          if (r.kind !== 'critique') return undefined;
          if (critique === 'throw') throw new Error('critique down');
          return 'gibberish';
        }),
      ).provider;
      const events = await run(provider);
      const approved = events.find((e) => e.type === 'approved');
      expect(approved?.type === 'approved' && approved.warnings.length > 0).toBe(true);
      expect(events.at(-1)).toMatchObject({ type: 'done', status: 'approved' });
    }
  });

  it('runs the cross-check loop when budget and schedule disagree', async () => {
    const lopsided = draftBudget(EVENT, true);
    const venue = lopsided.items.find((i) => i.category === 'venue');
    const ent = lopsided.items.find((i) => i.category === 'entertainment');
    if (venue === undefined || ent === undefined) throw new Error('fixture');
    const withoutEntertainment = {
      ...lopsided,
      items: lopsided.items
        .filter((i) => i !== ent)
        .map((i) => (i === venue ? { ...i, amount: i.amount + ent.amount } : i)),
    };
    const provider = createMockProvider(
      handler((r) =>
        r.kind === 'draft' && r.task === 'budget' && r.feedback.length === 0
          ? json(withoutEntertainment)
          : undefined,
      ),
    ).provider;
    const events = await run(provider);
    const crossChecks = events.filter((e) => e.type === 'cross-check');
    expect(crossChecks).toHaveLength(2);
    expect(crossChecks[0]).toMatchObject({ issues: [{ field: 'budget.entertainment' }] });
    expect(crossChecks[1]).toMatchObject({ issues: [] });
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'approved' });
  });

  it('reports an error when the model is unreachable', async () => {
    const provider = createMockProvider(() => {
      throw new Error('boom: secret-key-123');
    }).provider;
    const events = await run(provider);
    const last = events.at(-1);
    expect(last).toEqual({ type: 'error', message: 'The AI model could not be reached.' });
  });

  it('times out slow models instead of hanging', async () => {
    const provider = createMockProvider(() => new Promise<string>(() => undefined)).provider;
    const events = await collect(
      planEvent(EVENT, {
        provider,
        now: () => NOW,
        retry: { retries: 0, baseDelayMs: 0, timeoutMs: 20 },
      }),
    );
    expect(events.at(-1)).toMatchObject({ type: 'error' });
  });

  it('executes independent tasks concurrently and aborts siblings on cancellation', async () => {
    const started: string[] = [];
    let releasedSchedule = false;
    const provider = createMockProvider(async (r) => {
      if (r.kind === 'breakdown') return 'fallback';
      if (r.kind === 'critique') return json({ issues: [] });
      started.push(r.task);
      if (r.task === 'schedule') {
        await new Promise((resolve) => setTimeout(resolve, 25));
        releasedSchedule = true;
        return json(draftSchedule(EVENT));
      }
      // Budget and checklist complete before schedule finishes.
      expect(releasedSchedule).toBe(false);
      return r.task === 'budget'
        ? json(draftBudget(EVENT, true))
        : json(draftChecklist(EVENT, NOW));
    }).provider;

    const events = await run(provider);
    expect(started).toHaveLength(3);
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'approved' });

    const preAborted = new AbortController();
    preAborted.abort();
    const cancelled = await collect(
      planEvent(EVENT, {
        provider: createHeuristicProvider(() => NOW),
        now: () => NOW,
        retry: FAST_RETRY,
        signal: preAborted.signal,
      }),
    );
    expect(cancelled.at(-1)).toEqual({ type: 'error', message: 'Planning cancelled.' });
  });

  it('rejects cross-check revisions that fail cross-rules until fixed or exhausted', async () => {
    const lopsided = draftBudget(EVENT, true);
    const venue = lopsided.items.find((i) => i.category === 'venue');
    const ent = lopsided.items.find((i) => i.category === 'entertainment');
    if (venue === undefined || ent === undefined) throw new Error('fixture');
    const withoutEntertainment = {
      ...lopsided,
      items: lopsided.items
        .filter((i) => i !== ent)
        .map((i) => (i === venue ? { ...i, amount: i.amount + ent.amount } : i)),
    };
    const provider = createMockProvider(
      handler((r) =>
        r.kind === 'draft' && r.task === 'budget' ? json(withoutEntertainment) : undefined,
      ),
    ).provider;
    const events = await run(provider, 1);
    expect(kinds(events)).toContain('exhausted:budget');
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'needs-attention' });
  });
});
