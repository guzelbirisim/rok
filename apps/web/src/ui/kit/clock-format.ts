/** Clock text: "1:02:03" from an hour, "4:05" normally, "0:09.4" under 10 seconds. */
export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10_000) {
    const tenths = Math.floor(clamped / 100);
    return `0:0${Math.floor(tenths / 10)}.${tenths % 10}`;
  }
  const total = Math.floor(clamped / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * Time left on a clock `now`, from a reading of `ms` taken at device time `since`. A stopped clock
 * shows the reading; a running one counts down from when it was taken, not from when it was drawn.
 */
export function clockLeft(ms: number, running: boolean, since: number, now: number): number {
  return running ? Math.max(0, ms - (now - since)) : ms;
}
