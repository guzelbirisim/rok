import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBackoff } from './retry';

describe('createBackoff', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Resolves to whether `wait()` finished within `ms`. */
  async function waitsAtMost(wait: Promise<void>, ms: number): Promise<boolean> {
    let done = false;
    void wait.then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(ms);
    return done;
  }

  it('tries at once, then waits longer after each failure, up to 5 s', async () => {
    const backoff = createBackoff();
    expect(await waitsAtMost(backoff.wait(), 0)).toBe(true);
    expect(await waitsAtMost(backoff.wait(), 999)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    for (const delay of [2000, 4000, 5000, 5000]) {
      const wait = backoff.wait();
      expect(await waitsAtMost(wait, delay - 1)).toBe(false);
      expect(await waitsAtMost(wait, 1)).toBe(true);
    }
  });

  it('"Try now" ends a running wait at once', async () => {
    const backoff = createBackoff();
    await backoff.wait();
    const wait = backoff.wait();
    expect(await waitsAtMost(wait, 100)).toBe(false);
    backoff.now();
    expect(await waitsAtMost(wait, 0)).toBe(true);
  });

  it('"Try now" between attempts skips the next wait only', async () => {
    const backoff = createBackoff();
    await backoff.wait();
    backoff.now();
    expect(await waitsAtMost(backoff.wait(), 0)).toBe(true);
    expect(await waitsAtMost(backoff.wait(), 0)).toBe(false);
  });

  it('starts afresh after a connection worked', async () => {
    const backoff = createBackoff();
    await backoff.wait();
    const second = backoff.wait();
    await vi.advanceTimersByTimeAsync(1000);
    await second;
    backoff.reset();
    expect(await waitsAtMost(backoff.wait(), 0)).toBe(true);
  });
});
