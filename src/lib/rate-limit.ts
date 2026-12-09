export interface RateLimiter {
  /** Returns true when the call is allowed. */
  check(key: string, now?: number): boolean;
}

interface RateLimiterOptions {
  readonly limit: number;
  readonly windowMs: number;
  readonly maxKeys: number;
}

/** Creates a memory-bounded sliding-window rate limiter that resists active-key eviction floods. */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const hits = new Map<string, number[]>();

  const pruneExpired = (cutoff: number): void => {
    for (const [existingKey, times] of hits) {
      const active = times.filter((time) => time > cutoff);
      if (active.length === 0) hits.delete(existingKey);
      else if (active.length !== times.length) hits.set(existingKey, active);
    }
  };

  return {
    check(key, now = Date.now()) {
      const cutoff = now - options.windowMs;
      const recent = (hits.get(key) ?? []).filter((time) => time > cutoff);
      if (recent.length >= options.limit) {
        hits.set(key, recent);
        return false;
      }
      if (!hits.has(key) && hits.size >= options.maxKeys) {
        pruneExpired(cutoff);
        // Refuse new keys rather than evicting active penalized keys during key-flood attacks.
        if (hits.size >= options.maxKeys) return false;
      }
      recent.push(now);
      hits.delete(key);
      hits.set(key, recent);
      return true;
    },
  };
}
