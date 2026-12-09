import { describeEvent } from '@/lib/describe';
import { titleCase } from '@/lib/format';
import type { PlanState } from '@/lib/plan-state';

export function AgentTimeline({ state }: { readonly state: PlanState }) {
  const lastEvent = state.events.at(-1);
  const latest = lastEvent === undefined ? null : describeEvent(lastEvent);
  return (
    <section className="card" aria-labelledby="activity-heading">
      <h2 id="activity-heading">Agent activity</h2>
      <p className="hint" role="status">
        {state.status === 'running' && (latest?.text ?? 'Starting the agents…')}
        {state.status === 'done' &&
          `Finished after ${state.revisions} ${state.revisions === 1 ? 'revision' : 'revisions'}.`}
        {state.status === 'error' && (state.message ?? 'Something went wrong.')}
        {state.status === 'idle' && 'Submit the form to watch the three agents work.'}
      </p>
      <div role="log" aria-label="Agent activity log" aria-live="off">
        <ol className="timeline">
          {state.events.map((event, index) => {
            const entry = describeEvent(event);
            return (
              <li key={`${index}-${event.type}`} className={`tone-${entry.tone}`}>
                <span className="chip">{entry.agent}</span>
                {entry.text}
                {event.type === 'assignments' && event.tasks.length > 0 && (
                  <ul className="assignments">
                    {event.tasks.map((task) => (
                      <li key={task.id}>
                        <strong>{titleCase(task.kind)}:</strong> {task.instructions}
                      </li>
                    ))}
                  </ul>
                )}
                {entry.issues.length > 0 && (
                  <ul className="issues">
                    {entry.issues.map((issue, issueIndex) => (
                      <li key={`${issueIndex}-${issue.field}-${issue.severity}`}>
                        {issue.severity === 'error' ? 'Error' : 'Warning'}: {issue.message}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
