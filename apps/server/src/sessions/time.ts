/** Time and timers for sessions; tests swap in a fake so clocks are deterministic. */
export interface TimeSource {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

// setTimeout overflows above 2^31-1 ms (~24.8 days) and fires immediately.
const MAX_DELAY_MS = 2_147_483_647;

export const systemTime: TimeSource = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, MAX_DELAY_MS)).unref(),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};
