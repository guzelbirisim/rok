import type { EngineScore } from '@chessdc/rules';
import { DAILY_MAX_MOVES, DAILY_RESIGN_EVAL, type DailyEnding, type DailyStatus } from '@chessdc/shared';

/** Whether the computer, judging its own position, counts it as lost (resignation rule). */
export function isLostFor(score: EngineScore | undefined): boolean {
  if (!score) return false;
  return 'mate' in score ? score.mate <= 0 : score.cp <= DAILY_RESIGN_EVAL * 100;
}

/**
 * Days won in a row, counting back from today. Days still in progress at the head of the run
 * (and today before it is played) don't break it; a finished fail or a skipped day does.
 */
export function streakOf(attempts: readonly { day: number; status: DailyStatus }[], today: number): number {
  const byDay = new Map(attempts.map((a) => [a.day, a.status]));
  let day = today;
  while (day >= 1 && (byDay.get(day) === 'playing' || (day === today && !byDay.has(day)))) day--;
  let streak = 0;
  while (byDay.get(day) === 'won') {
    streak++;
    day--;
  }
  return streak;
}

/** 4:12, or 1:02:03 from an hour up. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const s = String(total % 60).padStart(2, '0');
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

const moveCount = (n: number) => `${n} ${n === 1 ? 'move' : 'moves'}`;

function failText(ending: DailyEnding, playerMoves: number): string {
  switch (ending) {
    case 'draw':
      return `Drew in ${moveCount(playerMoves)}`;
    case 'resigned':
      return `Resigned after ${moveCount(playerMoves)}`;
    case 'move-limit':
      return `Out of moves (${DAILY_MAX_MOVES})`;
    default:
      return `Lost in ${moveCount(playerMoves)}`;
  }
}

/** "chessdc daily #4 ♟ Won in 23 moves · 4:12 🔥3" or "chessdc daily #4 ❌ Lost in 31 moves". */
export function shareText(
  attempt: { number: number; status: DailyStatus; ending: DailyEnding; playerMoves: number; timeMs: number },
  streak: number,
): string {
  const head = `chessdc daily #${attempt.number}`;
  if (attempt.status !== 'won') return `${head} ❌ ${failText(attempt.ending, attempt.playerMoves)}`;
  const fire = streak > 0 ? ` 🔥${streak}` : '';
  return `${head} ♟ Won in ${moveCount(attempt.playerMoves)} · ${formatDuration(attempt.timeMs)}${fire}`;
}
