/**
 * Wait before trying Rok again after `failures` failed tries in a row: 1 s, 2 s, 4 s, then every 5 s. A server
 * restart or deploy takes seconds to a minute, and a player's clock may be running, so retries stay frequent.
 */
export function retryDelayMs(failures: number): number {
  return Math.min(1000 * 2 ** Math.max(failures - 1, 0), 5000);
}

export interface Backoff {
  /** Call before each attempt: waits retryDelayMs after failed attempts, not before the first. */
  wait(): Promise<void>;
  /** Ends the current wait at once, or skips the next one when none is running ("Try now"). */
  now(): void;
  /** The last attempt worked: the next one starts at once again. */
  reset(): void;
}

/** Waits between reconnect attempts that a player can cut short. */
export function createBackoff(): Backoff {
  let attempts = 0;
  let skip = false;
  let wake: (() => void) | null = null;
  return {
    async wait() {
      if (attempts > 0 && !skip) {
        const { promise, resolve } = Promise.withResolvers<void>();
        const timer = setTimeout(resolve, retryDelayMs(attempts));
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
        await promise;
        wake = null;
      }
      skip = false;
      attempts++;
    },
    now() {
      if (wake) wake();
      else skip = true;
    },
    reset() {
      attempts = 0;
      skip = false;
    },
  };
}
