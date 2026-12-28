import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { DAILY_MAX_MOVES, type DailyAttemptView, type DailyEnding, type GameResult, starsText } from '@rok/shared';

/** 4:12, or 1:02:03 from an hour up. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const s = String(total % 60).padStart(2, '0');
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** "5h 12m", "12m 30s", "45s": time until the next challenge. */
export function formatCountdown(i18n: I18n, ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return i18n._(msg`${h}h ${m}m`);
  if (m > 0) return i18n._(msg`${m}m ${s}s`);
  return i18n._(msg`${s}s`);
}

/**
 * The quest timer: time already counted on the server, plus this turn so far. It stops at the moment
 * you move, so it doesn't drop back while the bot thinks.
 */
export function questTime(a: { timeMs: number; playing: boolean; turnStarted: number; now: number; movedAt: number | null }): number {
  if (!a.playing) return a.timeMs;
  return a.timeMs + Math.max(0, (a.movedAt ?? a.now) - a.turnStarted);
}

const ENDINGS: Record<DailyEnding, MessageDescriptor> = {
  checkmate: msg`Checkmate!`,
  'computer-resigned': msg`The bot gave up!`,
  checkmated: msg`The bot found a mate`,
  draw: msg`It ended in a draw`,
  resigned: msg`You gave up`,
  'move-limit': msg`Out of moves`,
};

/** One short line about how an attempt ended. */
export function endingText(ending: DailyEnding): MessageDescriptor {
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

/**
 * The text Share posts or copies: "Rok daily quest #4 ⭐⭐⭐ Cleared in 23 moves · 4:12 🔥3" or
 * "Rok daily quest #4 ❌ Lost in 31 moves"; null while the quest is on. No stars until a win has them.
 */
export function shareLine(
  i18n: I18n,
  attempt: Pick<DailyAttemptView, 'number' | 'status' | 'ending' | 'playerMoves' | 'timeMs' | 'stars'>,
  streak: number,
): string | null {
  const { ending } = attempt;
  if (attempt.status === 'playing' || !ending) return null;
  const number = attempt.number;
  const moves = attempt.playerMoves;
  const head = i18n._(msg`Rok daily quest #${number}`);
  if (attempt.status !== 'won') {
    const max = DAILY_MAX_MOVES;
    const how =
      ending === 'draw'
        ? i18n._(msg`${plural(moves, { one: 'Drew in # move', other: 'Drew in # moves' })}`)
        : ending === 'resigned'
          ? i18n._(msg`${plural(moves, { one: 'Gave up after # move', other: 'Gave up after # moves' })}`)
          : ending === 'move-limit'
            ? i18n._(msg`Out of moves (${max})`)
            : i18n._(msg`${plural(moves, { one: 'Lost in # move', other: 'Lost in # moves' })}`);
    return `${head} ❌ ${how}`;
  }
  const cleared = i18n._(msg`${plural(moves, { one: 'Cleared in # move', other: 'Cleared in # moves' })}`);
  const fire = streak > 0 ? ` 🔥${streak}` : '';
  const stars = attempt.stars === null ? '' : ` ${starsText(attempt.stars)}`;
  return `${head}${stars} ${cleared} · ${formatDuration(attempt.timeMs)}${fire}`;
}
