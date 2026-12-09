import { err, ok, type Result } from './result';

export interface RetryOptions {
  readonly retries: number;
  readonly baseDelayMs: number;
  readonly timeoutMs: number;
}

export const DEFAULT_RETRY: RetryOptions = { retries: 2, baseDelayMs: 400, timeoutMs: 30_000 };

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

function abortError(): Error {
  return new DOMException('Aborted', 'AbortError');
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted === true) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Executes an async task with a hard timeout and cooperative AbortSignal propagation. */
export async function withTimeout<T>(
  task: (signal?: AbortSignal) => Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  if (isAborted(signal)) throw abortError();
  const attemptController = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;

  const timeout = new Promise<never>((_, reject) => {
    onAbort = (): void => {
      if (timer !== undefined) clearTimeout(timer);
      attemptController.abort();
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => {
      attemptController.abort();
      reject(new Error(`Timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([task(attemptController.signal), timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (onAbort !== undefined) signal?.removeEventListener('abort', onAbort);
  }
}

function isAborted(signal?: AbortSignal): boolean {
  return signal?.aborted === true;
}

export async function withRetry<T>(
  task: (signal?: AbortSignal) => Promise<T>,
  options: RetryOptions,
  signal?: AbortSignal,
): Promise<Result<T>> {
  let lastError = 'Unknown error';
  for (let attempt = 0; attempt <= options.retries; attempt++) {
    if (isAborted(signal)) return err('Aborted');
    try {
      return ok(await withTimeout(task, options.timeoutMs, signal));
    } catch (error) {
      lastError = errorMessage(error);
      if (isAborted(signal)) return err(lastError);
      if (attempt < options.retries) {
        try {
          await sleep(options.baseDelayMs * 2 ** attempt, signal);
        } catch (sleepError) {
          return err(errorMessage(sleepError));
        }
      }
    }
  }
  return err(lastError);
}
