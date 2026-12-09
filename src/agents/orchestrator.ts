import { DEFAULT_RETRY, type RetryOptions } from '@/lib/resilience';
import type { LlmProvider } from '@/llm/provider';
import type { AgentEvent } from '@/schemas/events';
import type { EventInput } from '@/schemas/event';
import type { Plan, TaskKind } from '@/schemas/plan';
import type { Assignment, Issue } from '@/schemas/review';
import { hasErrors, taskKindOfField } from '@/validators/common';
import { validateCross } from '@/validators/cross';
import { reviewDraft } from './devilsAdvocate';
import { runMastermind } from './mastermind';
import type { AgentDeps, TaggedOutput } from './types';
import { runWorkhorse } from './workhorse';

/** Default number of Devil's Advocate revision rounds allowed per task. */
export const DEFAULT_MAX_REVISIONS = 3;

/** Configuration options accepted by the event-planning multi-agent orchestrator. */
export interface OrchestratorOptions {
  readonly provider: LlmProvider;
  readonly now: () => Date;
  readonly maxRevisions?: number;
  readonly retry?: RetryOptions;
  readonly signal?: AbortSignal;
}

interface TaskRun {
  readonly output: TaggedOutput | null;
  readonly accepted: boolean;
  readonly attempts: number;
  readonly failure: string | null;
}

/** One task through the Workhorse -> Devil's Advocate loop, bounded by maxRevisions. */
async function* runTask(
  deps: AgentDeps,
  assignment: Assignment,
  event: EventInput,
  seed: TaggedOutput | null,
  initialFeedback: readonly Issue[],
  maxRevisions: number,
  extraValidate?: (candidate: TaggedOutput) => Issue[],
): AsyncGenerator<AgentEvent, TaskRun> {
  const task = assignment.kind;
  const lastAttempt = maxRevisions + 1;
  let latest = seed;
  let feedback = initialFeedback;

  for (let attempt = 1; attempt <= lastAttempt; attempt++) {
    if (deps.signal?.aborted === true) {
      return { output: latest, accepted: false, attempts: attempt - 1, failure: 'Cancelled.' };
    }
    yield { type: 'working', task, attempt };
    const drafted = await runWorkhorse(deps, assignment, event, feedback, latest ?? undefined);
    let issues: Issue[];
    if (drafted.ok) {
      latest = drafted.value;
      yield { type: 'reviewing', task, attempt };
      const baseIssues = await reviewDraft(deps, latest, event);
      const crossIssues = extraValidate === undefined ? [] : extraValidate(latest);
      issues = [...baseIssues, ...crossIssues];
      if (!hasErrors(issues)) {
        yield { type: 'approved', task, attempt, warnings: issues };
        return { output: latest, accepted: true, attempts: attempt, failure: null };
      }
    } else if (drafted.error.fatal) {
      return { output: latest, accepted: false, attempts: attempt, failure: drafted.error.message };
    } else {
      issues = [{ severity: 'error', field: task, message: drafted.error.message }];
    }
    feedback = issues;
    yield attempt < lastAttempt
      ? { type: 'rejected', task, attempt, issues }
      : { type: 'exhausted', task, issues };
  }
  return { output: latest, accepted: false, attempts: lastAttempt, failure: null };
}

function assemble(runs: ReadonlyMap<TaskKind, TaskRun>): Plan | null {
  const schedule = runs.get('schedule')?.output;
  const budget = runs.get('budget')?.output;
  const checklist = runs.get('checklist')?.output;
  if (
    schedule?.kind !== 'schedule' ||
    budget?.kind !== 'budget' ||
    checklist?.kind !== 'checklist'
  ) {
    return null;
  }
  return { schedule: schedule.output, budget: budget.output, checklist: checklist.output };
}

function withTaskOutput(plan: Plan, candidate: TaggedOutput): Plan {
  switch (candidate.kind) {
    case 'schedule':
      return { ...plan, schedule: candidate.output };
    case 'budget':
      return { ...plan, budget: candidate.output };
    case 'checklist':
      return { ...plan, checklist: candidate.output };
  }
}

function fatalMessage(run: TaskRun): string | null {
  if (run.failure !== null) return run.failure;
  return run.output === null ? 'The Workhorse could not produce a valid draft.' : null;
}

function bindParentAbort(controller: AbortController, parentSignal?: AbortSignal): () => void {
  const onParentAbort = (): void => {
    controller.abort();
  };
  if (parentSignal?.aborted === true) controller.abort();
  else parentSignal?.addEventListener('abort', onParentAbort, { once: true });
  return () => {
    parentSignal?.removeEventListener('abort', onParentAbort);
  };
}

/** Runs independent task generators concurrently and yields their events as they arrive. */
async function* runTaskGroup(
  tasks: readonly Assignment[],
  runOne: (assignment: Assignment, signal: AbortSignal) => AsyncGenerator<AgentEvent, TaskRun>,
  parentSignal?: AbortSignal,
): AsyncGenerator<AgentEvent, ReadonlyMap<TaskKind, TaskRun>> {
  const controller = new AbortController();
  const unbindAbort = bindParentAbort(controller, parentSignal);

  const queue: AgentEvent[] = [];
  let notify: (() => void) | null = null;
  let active = tasks.length;
  const results = new Map<TaskKind, TaskRun>();

  const wake = (): void => {
    const fn = notify;
    notify = null;
    fn?.();
  };

  const pump = async (assignment: Assignment): Promise<void> => {
    try {
      const gen = runOne(assignment, controller.signal);
      let step = await gen.next();
      while (!step.done) {
        queue.push(step.value);
        wake();
        step = await gen.next();
      }
      results.set(assignment.kind, step.value);
      if (fatalMessage(step.value) !== null) controller.abort();
    } finally {
      active -= 1;
      wake();
    }
  };

  const settled = Promise.all(tasks.map(pump));

  try {
    while (active > 0 || queue.length > 0) {
      if (queue.length > 0) {
        const nextEvent = queue.shift();
        if (nextEvent !== undefined) yield nextEvent;
        continue;
      }
      await new Promise<void>((resolve) => {
        notify = resolve;
      });
    }
    await settled;
  } finally {
    controller.abort();
    await settled.catch(() => undefined);
    unbindAbort();
  }

  return results;
}

function issuesForTask(issues: readonly Issue[], kind: TaskKind): Issue[] {
  return issues.filter((issue) => taskKindOfField(issue.field) === kind);
}

function buildDoneEvent(
  runs: ReadonlyMap<TaskKind, TaskRun>,
  plan: Plan,
  crossIssues: readonly Issue[],
): AgentEvent {
  const allAccepted = [...runs.values()].every((run) => run.accepted);
  const revisions = [...runs.values()].reduce(
    (total, run) => total + Math.max(0, run.attempts - 1),
    0,
  );
  return {
    type: 'done',
    plan,
    status: allAccepted && !hasErrors(crossIssues) ? 'approved' : 'needs-attention',
    revisions,
  };
}

/** Runs targeted concurrent revisions for previously accepted tasks that failed cross-check. */
async function* runCrossCheckRepair(
  deps: AgentDeps,
  tasks: readonly Assignment[],
  event: EventInput,
  runs: Map<TaskKind, TaskRun>,
  baseline: Plan,
  crossIssues: readonly Issue[],
  maxRevisions: number,
  signal?: AbortSignal,
): AsyncGenerator<AgentEvent, Plan> {
  const repairTasks = tasks.filter((assignment) => {
    const own = issuesForTask(crossIssues, assignment.kind);
    // A task that already used its revisions is not retried again by the cross-check.
    return hasErrors(own) && runs.get(assignment.kind)?.accepted === true;
  });

  const repaired = yield* runTaskGroup(
    repairTasks,
    (assignment, taskSignal) => {
      const own = issuesForTask(crossIssues, assignment.kind);
      const seed = runs.get(assignment.kind)?.output ?? null;
      return runTask(
        { ...deps, signal: taskSignal },
        assignment,
        event,
        seed,
        own,
        maxRevisions,
        (candidate) =>
          issuesForTask(validateCross(withTaskOutput(baseline, candidate)), assignment.kind),
      );
    },
    signal,
  );

  for (const [kind, run] of repaired) {
    if (run.output !== null) runs.set(kind, run);
  }
  return assemble(runs) ?? baseline;
}

function createBaseDeps(options: OrchestratorOptions): AgentDeps {
  return {
    provider: options.provider,
    now: options.now,
    retry: options.retry ?? DEFAULT_RETRY,
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  };
}

function findFatalRunFailure(
  tasks: readonly Assignment[],
  runs: ReadonlyMap<TaskKind, TaskRun>,
): string | null {
  for (const assignment of tasks) {
    const run = runs.get(assignment.kind);
    const failure =
      run === undefined ? 'The Workhorse could not produce a valid draft.' : fatalMessage(run);
    if (failure !== null) return failure;
  }
  return null;
}

/**
 * Pure async generator: yields typed events, performs no I/O except via the provider.
 * Mastermind assigns -> Workhorse + Devil's Advocate run concurrently per task -> cross-check.
 */
export async function* planEvent(
  event: EventInput,
  options: OrchestratorOptions,
): AsyncGenerator<AgentEvent> {
  const baseDeps = createBaseDeps(options);
  const maxRevisions = options.maxRevisions ?? DEFAULT_MAX_REVISIONS;

  const tasks = await runMastermind(baseDeps, event);
  if (options.signal?.aborted === true) {
    yield { type: 'error', message: 'Planning cancelled.' };
    return;
  }
  yield { type: 'assignments', provider: options.provider.name, tasks };

  const initialRuns = yield* runTaskGroup(
    tasks,
    (assignment, signal) =>
      runTask({ ...baseDeps, signal }, assignment, event, null, [], maxRevisions),
    options.signal,
  );

  const runs = new Map<TaskKind, TaskRun>(initialRuns);
  const failure = findFatalRunFailure(tasks, runs);
  if (failure !== null) {
    yield { type: 'error', message: failure };
    return;
  }

  let plan = assemble(runs);
  if (plan === null) {
    yield { type: 'error', message: 'The plan was incomplete. Please try again.' };
    return;
  }

  let crossIssues = validateCross(plan);
  yield { type: 'cross-check', issues: crossIssues };

  if (hasErrors(crossIssues)) {
    plan = yield* runCrossCheckRepair(
      baseDeps,
      tasks,
      event,
      runs,
      plan,
      crossIssues,
      maxRevisions,
      options.signal,
    );
    crossIssues = validateCross(plan);
    yield { type: 'cross-check', issues: crossIssues };
  }

  yield buildDoneEvent(runs, plan, crossIssues);
}
