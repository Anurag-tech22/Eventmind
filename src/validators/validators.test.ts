import { describe, expect, it } from 'vitest';
import { EVENT, NOW, validPlan } from '@/test/fixtures';
import { validateBudget } from './budget';
import { validateChecklist } from './checklist';
import { hasErrors, taskKindOfField } from './common';
import { validateCross } from './cross';
import { validateSchedule } from './schedule';
import { validateOutput } from './index';

const fields = (issues: { field: string }[]): string[] => issues.map((issue) => issue.field);

describe('validateBudget', () => {
  const plan = validPlan();
  it('accepts a correct budget', () => {
    expect(hasErrors(validateBudget(plan.budget, EVENT))).toBe(false);
  });
  it('rejects a total that differs from the stated budget and mismatched sums', () => {
    const issues = validateBudget({ ...plan.budget, total: 1_000 }, EVENT);
    expect(fields(issues)).toEqual(expect.arrayContaining(['budget.total', 'budget.items']));
  });
  it('rejects non-positive and duplicate lines', () => {
    const items = [...plan.budget.items, { category: 'venue' as const, amount: -5, note: '' }];
    const issues = validateBudget({ total: EVENT.budget - 5, items }, EVENT);
    expect(issues.filter((i) => i.field.startsWith('budget.items['))).toHaveLength(2);
  });
  it('requires contingency of 5-10%', () => {
    const noContingency = plan.budget.items.filter((i) => i.category !== 'contingency');
    expect(fields(validateBudget({ ...plan.budget, items: noContingency }, EVENT))).toContain(
      'budget.contingency',
    );
    const items = plan.budget.items.map((i) =>
      i.category === 'contingency' ? { ...i, amount: Math.round(EVENT.budget * 0.02) } : i,
    );
    expect(fields(validateBudget({ ...plan.budget, items }, EVENT))).toContain(
      'budget.contingency',
    );
  });
  it('warns, without rejecting, when cost per guest is tiny', () => {
    const tiny = { ...EVENT, budget: 1_000, guests: 1_000 };
    const issues = validateBudget(
      {
        total: 1_000,
        items: [
          { category: 'catering', amount: 920, note: '' },
          { category: 'contingency', amount: 80, note: '' },
        ],
      },
      tiny,
    );
    expect(issues.map((i) => i.severity)).toEqual(['warning', 'warning']);
  });
});

describe('validateSchedule', () => {
  const base = validPlan().schedule;
  it('accepts a correct schedule', () => {
    expect(hasErrors(validateSchedule(base, EVENT, NOW))).toBe(false);
  });
  it('rejects past dates', () => {
    expect(fields(validateSchedule(base, { ...EVENT, date: '2026-01-01' }, NOW))).toContain('date');
  });
  it('rejects overlaps and inverted slots', () => {
    const items = base.items.map((i) =>
      i.kind === 'meal' ? { ...i, start: '18:30', end: '18:10' } : i,
    );
    expect(hasErrors(validateSchedule({ items }, EVENT, NOW))).toBe(true);
    const overlap = base.items.map((i) =>
      i.kind === 'meal' ? { ...i, start: '18:00', end: '19:00' } : i,
    );
    expect(
      validateSchedule({ items: overlap }, EVENT, NOW).some((i) => i.message.includes('overlaps')),
    ).toBe(true);
  });
  it('requires setup and teardown in the right order', () => {
    const noSetup = base.items.filter((i) => i.kind !== 'setup');
    expect(fields(validateSchedule({ items: noSetup }, EVENT, NOW))).toContain('schedule.setup');
    const noTeardown = base.items.filter((i) => i.kind !== 'teardown');
    expect(fields(validateSchedule({ items: noTeardown }, EVENT, NOW))).toContain(
      'schedule.teardown',
    );
    const late = base.items.map((i) =>
      i.kind === 'setup' ? { ...i, end: '18:20', start: '18:10' } : i,
    );
    expect(
      validateSchedule({ items: late }, EVENT, NOW).some((i) =>
        i.message.includes('Setup must finish'),
      ),
    ).toBe(true);
    const early = base.items.map((i) =>
      i.kind === 'teardown' ? { ...i, start: '19:00', end: '19:30' } : i,
    );
    expect(
      validateSchedule({ items: early }, EVENT, NOW).some((i) =>
        i.message.includes('Teardown must start'),
      ),
    ).toBe(true);
  });
  it('requires event slots and warns on very short events', () => {
    const only = base.items.filter((i) => i.kind === 'setup' || i.kind === 'teardown');
    expect(fields(validateSchedule({ items: only }, EVENT, NOW))).toContain('schedule.items');
    const short = base.items.filter(
      (i) => i.kind === 'setup' || i.kind === 'teardown' || i.kind === 'arrival',
    );
    expect(
      validateSchedule({ items: short }, EVENT, NOW).some((i) => i.severity === 'warning'),
    ).toBe(true);
  });
});

describe('validateChecklist', () => {
  const base = validPlan().checklist;
  it('accepts a correct checklist', () => {
    expect(hasErrors(validateChecklist(base, EVENT, NOW))).toBe(false);
  });
  it('rejects duplicates and bad due dates', () => {
    const first = base.tasks[0];
    if (first === undefined) throw new Error('fixture empty');
    const tasks = [
      ...base.tasks,
      { ...first, title: first.title.toUpperCase(), dueDate: '2027-02-01' },
      { ...first, title: 'Old task', dueDate: '2026-01-01' },
    ];
    const messages = validateChecklist({ tasks }, EVENT, NOW)
      .map((i) => i.message)
      .join('|');
    expect(messages).toMatch(/Duplicate/);
    expect(messages).toMatch(/after the event/);
    expect(messages).toMatch(/in the past/);
  });
  it('scales requirements with guest count', () => {
    const stripped = base.tasks.filter(
      (t) => t.category !== 'catering' && !/seat|security/i.test(t.title),
    );
    const big = { ...EVENT, guests: 400 };
    const issues = fields(validateChecklist({ tasks: stripped }, big, NOW));
    expect(issues).toEqual(
      expect.arrayContaining([
        'checklist.tasks',
        'checklist.catering',
        'checklist.seating',
        'checklist.security',
      ]),
    );
  });
  it('uses a lower task minimum for small events', () => {
    const small = { ...EVENT, guests: 10 };
    expect(hasErrors(validateChecklist({ tasks: base.tasks.slice(0, 6) }, small, NOW))).toBe(false);
    expect(hasErrors(validateChecklist({ tasks: base.tasks.slice(0, 5) }, small, NOW))).toBe(true);
  });
});

describe('validateCross and dispatch', () => {
  it('passes a consistent plan', () => {
    expect(validateCross(validPlan())).toEqual([]);
  });
  it('flags schedule items with no budget line or task and unfunded checklist gaps', () => {
    const plan = validPlan();
    const budget = {
      ...plan.budget,
      items: plan.budget.items.filter((i) => i.category !== 'catering'),
    };
    const checklist = {
      tasks: plan.checklist.tasks.filter(
        (t) => t.category !== 'entertainment' && t.category !== 'decor',
      ),
    };
    const issues = validateCross({ ...plan, budget, checklist });
    expect(fields(issues)).toEqual(
      expect.arrayContaining(['budget.catering', 'checklist.entertainment', 'checklist.decor']),
    );
    expect(issues.filter((i) => i.field === 'checklist.entertainment')).toHaveLength(1);
  });
  it('dispatches by kind and maps fields to tasks', () => {
    const plan = validPlan();
    expect(validateOutput({ kind: 'schedule', output: plan.schedule }, EVENT, NOW)).toEqual([]);
    expect(validateOutput({ kind: 'budget', output: plan.budget }, EVENT, NOW)).toEqual([]);
    expect(validateOutput({ kind: 'checklist', output: plan.checklist }, EVENT, NOW)).toEqual([]);
    expect(taskKindOfField('budget.items[1]')).toBe('budget');
    expect(taskKindOfField('schedule.setup')).toBe('schedule');
    expect(taskKindOfField('checklist.tasks')).toBe('checklist');
    expect(taskKindOfField('date')).toBeNull();
  });
});
