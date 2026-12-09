// @vitest-environment jsdom
import axe from 'axe-core';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatSse } from '@/lib/sse';
import type { AgentEvent } from '@/schemas/events';
import { EVENT, validPlan } from '@/test/fixtures';
import { EventForm } from './EventForm';
import { PlanView } from './PlanView';
import { PlannerApp } from './PlannerApp';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** axe-core cannot compute colour contrast in jsdom, so that rule is covered by design tokens instead. */
async function violations(container: HTMLElement): Promise<string[]> {
  const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

describe('axe accessibility audit', () => {
  it('has no violations in the empty and invalid form', async () => {
    const { container } = render(<EventForm disabled={false} onSubmit={vi.fn()} />);
    expect(await violations(container)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Plan my event' }));
    expect(await violations(container)).toEqual([]);
  });

  it('has no violations in the results tables', async () => {
    const { container } = render(
      <PlanView plan={validPlan()} outcome="approved" headingRef={createRef()} event={EVENT} />,
    );
    expect(await violations(container)).toEqual([]);
  });
});

describe('PlannerApp integration', () => {
  it('submits the form and displays the plan with focus on the results heading', async () => {
    const events: AgentEvent[] = [
      { type: 'working', task: 'budget', attempt: 1 },
      { type: 'done', plan: validPlan(), status: 'approved', revisions: 0 },
    ];
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const event of events) controller.enqueue(encoder.encode(formatSse(event)));
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)));
    const { container } = render(<PlannerApp />);
    const future = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    await userEvent.type(screen.getByLabelText('Event date'), future);
    await userEvent.click(screen.getByRole('button', { name: 'Plan my event' }));
    const heading = await screen.findByRole('heading', { name: 'Your plan' });
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
    expect(screen.getAllByRole('table')).toHaveLength(3);
    expect(await violations(container)).toEqual([]);
  });
});
