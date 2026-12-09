'use client';

import { useMemo, useState } from 'react';
import { formatInr, titleCase } from '@/lib/format';
import type { EventInput } from '@/schemas/event';
import type { Plan } from '@/schemas/plan';

interface PlanViewProps {
  readonly plan: Plan;
  readonly outcome: 'approved' | 'needs-attention' | null;
  readonly headingRef: React.RefObject<HTMLHeadingElement | null>;
  readonly event?: EventInput | null;
}

export function PlanView({ plan, outcome, headingRef, event }: PlanViewProps) {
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

  const downloadJson = (): void => {
    const payload = JSON.stringify({ event: event ?? null, outcome, plan }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'eventmind-plan.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section aria-labelledby="plan-heading">
      <div className="plan-header">
        <h2 id="plan-heading" ref={headingRef} tabIndex={-1}>
          Your plan
        </h2>
        <div className="plan-actions">
          <button type="button" className="tool" onClick={downloadJson}>
            Download JSON
          </button>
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
      <p className={needsAttention ? 'banner warn' : 'banner'}>
        {needsAttention
          ? 'The Devil’s Advocate still has open concerns. Review the activity log before relying on this plan.'
          : 'Approved by the Devil’s Advocate: all checks passed.'}
      </p>
      <div className="card scroll" role="region" aria-label="Schedule table" tabIndex={0}>
        <table>
          <caption>Schedule</caption>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Activity</th>
              <th scope="col">Type</th>
            </tr>
          </thead>
          <tbody>
            {schedule.map((item) => (
              <tr key={`${item.start}-${item.end}-${item.kind}-${item.title}`}>
                <td>
                  {item.start}–{item.end}
                </td>
                <td>{item.title}</td>
                <td>{titleCase(item.kind)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card scroll" role="region" aria-label="Budget table" tabIndex={0}>
        <table>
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
            {plan.budget.items.map((item) => (
              <tr key={item.category}>
                <th scope="row">{titleCase(item.category)}</th>
                <td className="num">{formatInr(item.amount)}</td>
                <td className="num">{((item.amount / plan.budget.total) * 100).toFixed(1)}%</td>
                <td>{item.note}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="num">{formatInr(plan.budget.total)}</td>
              <td className="num">100%</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="card scroll" role="region" aria-label="Checklist table" tabIndex={0}>
        <table>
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
                        toggleTask(key);
                      }}
                    />
                  </td>
                  <td>{task.dueDate}</td>
                  <td className={isDone ? 'task-done' : undefined}>{task.title}</td>
                  <td>{titleCase(task.category)}</td>
                  <td>{titleCase(task.owner)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
