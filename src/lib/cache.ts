/**
 * TTL cache with stale-while-revalidate and single-flight.
 *
 * Autocomplete fires on nearly every keystroke, so the fetch behind it has to be cheap
 * to skip: a fresh hit returns immediately, an expired entry serves the old value while a
 * refresh runs in the background, concurrent callers share one fetch, and a failed fetch
 * keeps the last good value instead of blanking the list.
 */

export interface Clock {
  now(): number;
}

const systemClock: Clock = { now: () => Date.now() };

export interface CacheOptions {
  ttlMs: number;
  clock?: Clock;
}

export interface Cache<T> {
  get(): Promise<T>;
  invalidate(): void;
  /** Current value without triggering a fetch. */
  peek(): T | undefined;
}

export function createCache<T>(fetchValue: () => Promise<T>, options: CacheOptions): Cache<T> {
  const { ttlMs, clock = systemClock } = options;
  let entry: { at: number; value: T } | undefined;
  let inflight: Promise<T> | undefined;

  const refresh = (): Promise<T> =>
    fetchValue()
      .then((value) => {
        entry = { at: clock.now(), value };
        return value;
      })
      .catch(() => entry?.value as T)
      .finally(() => {
        inflight = undefined;
      });

  return {
    async get(): Promise<T> {
      const fresh = entry !== undefined && clock.now() - entry.at < ttlMs;
      if (fresh) return entry!.value;
      if (inflight === undefined) inflight = refresh();
      // Serve stale data while the refresh runs, if we have any.
      return entry !== undefined ? entry.value : inflight;
    },
    invalidate(): void {
      entry = undefined;
    },
    peek(): T | undefined {
      return entry?.value;
    },
  };
}