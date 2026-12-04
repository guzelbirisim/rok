import type { DailyAttemptView, DailyEnding, GameResult } from '@rok/shared';

/** 4:12, or 1:02:03 from an hour up. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const s = String(total % 60).padStart(2, '0');
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** "5h 12m", "12m 30s", "45s": time until the next challenge. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

const ENDINGS: Record<DailyEnding, string> = {
  checkmate: 'Checkmate!',
  'computer-resigned': 'The bot gave up!',
  checkmated: 'The bot found a mate',
  draw: 'It ended in a draw',
  resigned: 'You gave up',
  'move-limit': 'Out of moves',
};

/** One short line about how an attempt ended. */
export function endingText(ending: DailyEnding): string {
  return ENDINGS[ending];
}

/**
 * A finished attempt as a board result (who won, and the termination behind it) for the final-position
 * marks; null while it's being played. Out of moves has no winner on the board, so it gets none.
 */
export function attemptOutcome(
  attempt: Pick<DailyAttemptView, 'status' | 'ending' | 'termination' | 'color'>,
): { result: GameResult; termination: string } | null {
  if (attempt.status === 'playing' || !attempt.ending || !attempt.termination || attempt.ending === 'move-limit') return null;
  if (attempt.ending === 'draw') return { result: '1/2-1/2', termination: attempt.termination };
  const whiteWon = (attempt.status === 'won') === (attempt.color === 'white');
  return { result: whiteWon ? '1-0' : '0-1', termination: attempt.termination };
}
