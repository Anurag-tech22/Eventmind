'use client';

import { useMemo, useState, type ReactElement, type ReactNode, type RefObject } from 'react';
import { formatInr, titleCase } from '@/lib/format';
import type { EventInput } from '@/schemas/event';
import type { Budget, ChecklistTask, Plan, ScheduleItem } from '@/schemas/plan';

interface PlanViewProps {
  readonly plan: Plan;
  readonly outcome: 'approved' | 'needs-attention' | null;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly event?: EventInput | null;
  readonly concerns?: readonly string[];
}

function TableCard({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="card scroll" role="region" aria-label={label} tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}

function ScheduleTable({ items }: { readonly items: readonly ScheduleItem[] }): ReactElement {
  return (
    <TableCard label="Schedule table">
      <caption>Schedule</caption>
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Activity</th>
          <th scope="col">Type</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={`${item.start}-${item.end}-${item.kind}-${item.title}`}>
            <td className="nowrap">
              {item.start}–{item.end}
            </td>
            <td>{item.title}</td>
            <td>{titleCase(item.kind)}</td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  );
}

function BudgetTable({ budget }: { readonly budget: Budget }): ReactElement {
  return (
    <TableCard label="Budget table">
      <caption>Budget split</caption>
      <thead>
        <tr>
          <th scope="col">Category</th>
          <th scope="col" className="num">
            Amount
          </th>
          <th scope="col" className="num">
            Share
          </th>
          <th scope="col">Note</th>
        </tr>
      </thead>
      <tbody>
        {budget.items.map((item) => (
          <tr key={item.category}>
            <th scope="row">{titleCase(item.category)}</th>
            <td className="num">{formatInr(item.amount)}</td>
            <td className="num">{((item.amount / budget.total) * 100).toFixed(1)}%</td>
            <td>{item.note}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          <td className="num">{formatInr(budget.total)}</td>
          <td className="num">100%</td>
          <td />
        </tr>
      </tfoot>
    </TableCard>
  );
}

function ChecklistTable({
  tasks,
  completed,
  onToggle,
}: {
  readonly tasks: readonly ChecklistTask[];
  readonly completed: ReadonlySet<string>;
  readonly onToggle: (key: string) => void;
}): ReactElement {
  return (
    <TableCard label="Checklist table">
      <caption>Checklist</caption>
      <thead>
        <tr>
          <th scope="col" className="check-cell">
            Done
          </th>
          <th scope="col">Due</th>
          <th scope="col">Task</th>
          <th scope="col">Category</th>
          <th scope="col">Owner</th>
        </tr>
      </thead>
      <tbody>
        {tasks.map((task) => {
          const key = `${task.dueDate}:${task.title}`;
          const isDone = completed.has(key);
          return (
            <tr key={key}>
              <td className="check-cell">
                <input
                  type="checkbox"
                  checked={isDone}
                  aria-label={`Mark "${task.title}" complete`}
                  onChange={() => {
                    onToggle(key);
                  }}
                />
              </td>
              <td className="nowrap">{task.dueDate}</td>
              <td className={isDone ? 'task-done' : undefined}>{task.title}</td>
              <td>{titleCase(task.category)}</td>
              <td>{titleCase(task.owner)}</td>
            </tr>
          );
        })}
      </tbody>
    </TableCard>
  );
}

/** Renders the validated event summary, verification banner, schedule, budget split, and checklist. */
export function PlanView({
  plan,
  outcome,
  headingRef,
  event,
  concerns = [],
}: PlanViewProps): ReactElement {
  const [completed, setCompleted] = useState<ReadonlySet<string>>(() => new Set());
  const schedule = useMemo(
    () => [...plan.schedule.items].sort((a, b) => a.start.localeCompare(b.start)),
    [plan.schedule.items],
  );
  const tasks = useMemo(
    () => [...plan.checklist.tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [plan.checklist.tasks],
  );
  const needsAttention = outcome === 'needs-attention';

  const toggleTask = (key: string): void => {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <section aria-labelledby="plan-heading">
      <div className="plan-header">
        <h2 id="plan-heading" ref={headingRef} tabIndex={-1} aria-describedby="plan-outcome">
          Your plan
        </h2>
        <div className="plan-actions">
          <button
            type="button"
            className="tool"
            onClick={() => {
              window.print();
            }}
          >
            Print plan
          </button>
        </div>
      </div>
      {event !== undefined && event !== null && (
        <ul className="summary" aria-label="Planned event details">
          <li>Event: {event.eventType}</li>
          <li>Date: {event.date}</li>
          <li>Guests: {event.guests}</li>
          <li>Budget: {formatInr(event.budget)}</li>
        </ul>
      )}
      <div id="plan-outcome" role="status" className={needsAttention ? 'banner warn' : 'banner'}>
        <p>
          {needsAttention
            ? 'The Devil’s Advocate still has open concerns. Review the items below before relying on this plan.'
            : 'Approved by the Devil’s Advocate: all checks passed.'}
        </p>
        {needsAttention && concerns.length > 0 && (
          <ul className="concern-list">
            {concerns.map((concern) => (
              <li key={concern}>{concern}</li>
            ))}
          </ul>
        )}
      </div>
      <ScheduleTable items={schedule} />
      <BudgetTable budget={plan.budget} />
      <ChecklistTable tasks={tasks} completed={completed} onToggle={toggleTask} />
    </section>
  );
}
