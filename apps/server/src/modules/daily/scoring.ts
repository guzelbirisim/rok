import type { DailyStatus } from '@rok/shared';

/** Days played that earn a streak freeze. */
export const FREEZE_EARNED_AFTER = 7;

export interface StreakInfo {
  /** Days played in a row, up to today. A frozen day keeps the run but doesn't add to it. */
  days: number;
  /** Whether today counts already. */
  playedToday: boolean;
  /** The longest run ever. */
  best: number;
  /** Whether a freeze is ready for the next missed day. One at most. */
  freeze: boolean;
  /** Days to play until the next freeze; 0 while one is ready. */
  freezeIn: number;
  /** Missed days a freeze covered. */
  frozen: ReadonlySet<number>;
}

/**
 * A player's streak: days in a row they played, meaning they finished that day's first run, win or lose.
 * Worked out from their attempts alone, so finishing an old run late mends the streak it broke.
 *
 * Every FREEZE_EARNED_AFTER days played earn a freeze (none while one is ready), and the next missed day
 * uses it up. Today before it is played, and runs still in progress at the head, don't count as missed.
 */
export function streakInfo(attempts: readonly { day: number; status: DailyStatus }[], today: number): StreakInfo {
  const status = new Map(attempts.map((a) => [a.day, a.status]));
  const isPlayed = (day: number) => status.has(day) && status.get(day) !== 'playing';
  const frozen = new Set<number>();
  let days = 0;
  let best = 0;
  let freeze = false;
  let progress = 0;
  const played = [...status.keys()].filter(isPlayed);
  if (played.length > 0) {
    const first = Math.min(...played);
    let last = today;
    while (last > first && !isPlayed(last) && (last === today || status.has(last))) last--;
    for (let day = first; day <= last; day++) {
      if (isPlayed(day)) {
        days++;
        best = Math.max(best, days);
        if (!freeze && ++progress === FREEZE_EARNED_AFTER) {
          freeze = true;
          progress = 0;
        }
      } else if (freeze && days > 0) {
        freeze = false;
        frozen.add(day);
      } else days = 0;
    }
  }
  return { days, playedToday: isPlayed(today), best, freeze, freezeIn: freeze ? 0 : FREEZE_EARNED_AFTER - progress, frozen };
}

/**
 * A server's run: days in a row, back from `today`, on which someone played. Today not played yet doesn't
 * break it. Returns the run length and its first day (0 when there is no run).
 */
export function serverRunOf(playedDays: ReadonlySet<number>, today: number): { days: number; first: number; playedToday: boolean } {
  const playedToday = playedDays.has(today);
  let day = playedToday ? today : today - 1;
  let days = 0;
  while (playedDays.has(day)) {
    days++;
    day--;
  }
  return { days, first: days > 0 ? day + 1 : 0, playedToday };
}
