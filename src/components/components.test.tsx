// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialPlanState } from '@/lib/plan-state';
import { EVENT, NOW, validPlan } from '@/test/fixtures';
import { AgentTimeline } from './AgentTimeline';
import { EventForm } from './EventForm';
import { PlanView } from './PlanView';
import { PlannerApp } from './PlannerApp';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('EventForm', () => {
  it('shows accessible errors, clears error on edit, and focuses the first invalid field', async () => {
    const onSubmit = vi.fn();
    render(<EventForm disabled={false} onSubmit={onSubmit} now={() => NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Plan my event' }));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.length).toBeGreaterThan(0);
    expect(onSubmit).not.toHaveBeenCalled();
    const date = screen.getByLabelText('Event date');
    expect(date.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(date);
    await userEvent.type(date, '2027-02-10');
    expect(date.getAttribute('aria-invalid')).toBe('false');
  });
  it('submits parsed values', async () => {
    const onSubmit = vi.fn();
    render(<EventForm disabled={false} onSubmit={onSubmit} now={() => NOW} />);
    await userEvent.type(screen.getByLabelText('Event date'), '2027-02-10');
    await userEvent.click(screen.getByRole('button', { name: 'Plan my event' }));
    expect(onSubmit).toHaveBeenCalledWith({
      eventType: 'Annual Day',
      date: '2027-02-10',
      budget: 200000,
      guests: 120,
    });
  });
  it('disables submit and offers cancel while agents work', async () => {
    const onCancel = vi.fn();
    render(<EventForm disabled onSubmit={vi.fn()} onCancel={onCancel} />);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Agents are working…' }).disabled,
    ).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel planning' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe('AgentTimeline', () => {
  it('announces status, renders Mastermind instructions and rejection reasons', () => {
    render(
      <AgentTimeline
        state={{
          ...initialPlanState,
          status: 'running',
          events: [
            {
              type: 'assignments',
              provider: 'offline-planner',
              tasks: [
                {
                  id: 't1',
                  kind: 'budget',
                  assignee: 'workhorse',
                  instructions: 'Split INR 200000 carefully.',
                },
              ],
            },
            {
              type: 'rejected',
              task: 'budget',
              attempt: 1,
              issues: [{ severity: 'error', field: 'budget.items', message: 'Items do not sum' }],
            },
            {
              type: 'approved',
              task: 'schedule',
              attempt: 1,
              warnings: [{ severity: 'warning', field: 'schedule', message: 'Short event' }],
            },
          ],
        }}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Approved the schedule');
    expect(screen.getByText(/Split INR 200000 carefully/)).toBeTruthy();
    expect(screen.getByText(/Items do not sum/)).toBeTruthy();
    expect(screen.getByText(/Warning: Short event/)).toBeTruthy();
  });
  it('covers idle, done and error states', () => {
    const { rerender } = render(<AgentTimeline state={initialPlanState} />);
    expect(screen.getByRole('status').textContent).toContain('Submit the form');
    rerender(<AgentTimeline state={{ ...initialPlanState, status: 'done', revisions: 1 }} />);
    expect(screen.getByRole('status').textContent).toContain('1 revision.');
    rerender(<AgentTimeline state={{ ...initialPlanState, status: 'done', revisions: 2 }} />);
    expect(screen.getByRole('status').textContent).toContain('2 revisions.');
    rerender(<AgentTimeline state={{ ...initialPlanState, status: 'error', message: 'Down' }} />);
    expect(screen.getByRole('status').textContent).toContain('Down');
    rerender(<AgentTimeline state={{ ...initialPlanState, status: 'error', message: null }} />);
    expect(screen.getByRole('status').textContent).toContain('Something went wrong.');
  });
});

describe('PlanView', () => {
  it('renders tables, escapes text, toggles tasks, and exports or prints', async () => {
    const plan = validPlan();
    const first = plan.checklist.tasks[0];
    if (first === undefined) throw new Error('fixture');
    const hostile = {
      ...plan,
      checklist: {
        tasks: [
          { ...first, title: '<img src=x onerror=alert(1)>' },
          ...plan.checklist.tasks.slice(1),
        ],
      },
    };
    const createObjectUrl = vi.fn(() => 'blob:mock');
    const revokeObjectUrl = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: createObjectUrl, revokeObjectURL: revokeObjectUrl });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const printMock = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    const { container } = render(
      <PlanView plan={hostile} outcome="approved" headingRef={createRef()} event={EVENT} />,
    );
    expect(screen.getAllByRole('table')).toHaveLength(3);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(screen.getByText(/Event: Annual Day/)).toBeTruthy();

    const checkbox = screen.getAllByRole<HTMLInputElement>('checkbox')[0];
    if (checkbox === undefined) throw new Error('missing checkbox');
    expect(checkbox.checked).toBe(false);
    await userEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    await userEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
    expect(createObjectUrl).toHaveBeenCalledOnce();
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:mock');

    await userEvent.click(screen.getByRole('button', { name: 'Print plan' }));
    expect(printMock).toHaveBeenCalledOnce();
  });
  it('warns when concerns remain', () => {
    render(<PlanView plan={validPlan()} outcome="needs-attention" headingRef={createRef()} />);
    expect(screen.getByText(/open concerns/)).toBeTruthy();
  });
});

describe('PlannerApp error focus', () => {
  it('focuses an accessible error alert when planning fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ error: 'Rate limit hit.' }, { status: 429 })),
    );
    render(<PlannerApp />);
    const future = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    await userEvent.type(screen.getByLabelText('Event date'), future);
    await userEvent.click(screen.getByRole('button', { name: 'Plan my event' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Rate limit hit.');
    expect(document.activeElement).toBe(alert);
  });
});
