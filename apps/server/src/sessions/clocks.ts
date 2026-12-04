import type { ClockView, TimeControl } from '@rok/shared';

/**
 * Game clocks keyed by clock id. `remaining` is exact as of the last settle; `running` holds the
 * time each ticking clock was last settled. Settling on every change keeps the math trivial.
 */
export interface ClockState {
  controls: Record<string, TimeControl>;
  remaining: Record<string, number>;
  running: Record<string, number>;
}

export function initClocks(controls: Record<string, TimeControl>): ClockState {
  const remaining: Record<string, number> = {};
  for (const [key, tc] of Object.entries(controls)) remaining[key] = tc.initialMs;
  return { controls, remaining, running: {} };
}

export function timeLeft(clocks: ClockState, key: string, now: number): number {
  const remaining = clocks.remaining[key] ?? 0;
  const since = clocks.running[key];
  return since === undefined ? remaining : remaining - (now - since);
}

/**
 * Charges elapsed time up to `now`, adds increments to clocks that were running and just ended a
 * turn, then starts exactly `nextRunning`.
 */
export function advanceClocks(
  clocks: ClockState,
  now: number,
  turnEndedFor: readonly string[],
  nextRunning: readonly string[],
): ClockState {
  const remaining = { ...clocks.remaining };
  for (const key of Object.keys(clocks.running)) remaining[key] = Math.max(0, timeLeft(clocks, key, now));
  for (const key of turnEndedFor) {
    if (clocks.running[key] !== undefined) remaining[key] = (remaining[key] ?? 0) + (clocks.controls[key]?.incrementMs ?? 0);
  }
  const running: Record<string, number> = {};
  for (const key of nextRunning) if (key in remaining) running[key] = now;
  return { controls: clocks.controls, remaining, running };
}

/** Running clocks that reach zero first, with when. Several when they run out at the same instant. */
export function nextFlag(clocks: ClockState): { keys: string[]; at: number } | null {
  let next: { keys: string[]; at: number } | null = null;
  for (const [key, since] of Object.entries(clocks.running)) {
    const at = since + (clocks.remaining[key] ?? 0);
    if (!next || at < next.at) next = { keys: [key], at };
    else if (at === next.at) next.keys.push(key);
  }
  return next;
}

/** After a restart: running clocks resume from `now` as if no time passed while the server was down. */
export function shiftClocks(clocks: ClockState, pausedMs: number): ClockState {
  const running: Record<string, number> = {};
  for (const [key, since] of Object.entries(clocks.running)) running[key] = since + pausedMs;
  return { ...clocks, running };
}

/** Adds `ms` to a clock, ticking or not: its flag moves back by exactly that much. */
export function addTime(clocks: ClockState, key: string, ms: number): ClockState {
  const remaining = clocks.remaining[key];
  if (remaining === undefined) return clocks;
  return { ...clocks, remaining: { ...clocks.remaining, [key]: remaining + ms } };
}

export function clockViews(clocks: ClockState, now: number): Record<string, ClockView> {
  const views: Record<string, ClockView> = {};
  for (const key of Object.keys(clocks.remaining)) {
    views[key] = { remainingMs: Math.max(0, timeLeft(clocks, key, now)), running: clocks.running[key] !== undefined };
  }
  return views;
}
