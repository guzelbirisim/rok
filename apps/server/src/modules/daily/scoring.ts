import { type EngineScore, winPercent } from '@rok/rules';
import { DAILY_MAX_MOVES, DAILY_RESIGN_EVAL, type DailyEnding, type DailyStatus, questStars, starsText } from '@rok/shared';

/** Whether the computer, judging its own position, counts it as lost (resignation rule). */
export function isLostFor(score: EngineScore | undefined): boolean {
  if (!score) return false;
  return 'mate' in score ? score.mate <= 0 : score.cp <= DAILY_RESIGN_EVAL * 100;
}

/** Centipawns standing in for a forced mate, so scores fit one integer column. */
export const MATE_CP = 10_000;

/** An engine score as centipawns from the side to move; mates become +-MATE_CP ("mate 0" means mated). */
export function scoreCp(score: EngineScore): number {
  if ('cp' in score) return score.cp;
  return score.mate > 0 ? MATE_CP : -MATE_CP;
}

/** The bot's winning chances 0-100 from a score in centipawns from its own side. */
export function botHealthOf(botCp: number): number {
  return Math.round(winPercent({ type: 'cp', value: botCp }));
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

/** The longest run of won days in a row, ever. */
export function bestStreakOf(attempts: readonly { day: number; status: DailyStatus }[]): number {
  const won = attempts.filter((a) => a.status === 'won').map((a) => a.day);
  won.sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (const [i, day] of won.entries()) {
    run = i > 0 && won[i - 1] === day - 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/**
 * A server's run: days in a row, back from today, on which someone won. Today not won yet doesn't
 * break it. Returns the run length and its first day (0 when there is no run).
 */
export function serverRunOf(wonDays: ReadonlySet<number>, today: number): { days: number; first: number; wonToday: boolean } {
  const wonToday = wonDays.has(today);
  let day = wonToday ? today : today - 1;
  let days = 0;
  while (wonDays.has(day)) {
    days++;
    day--;
  }
  return { days, first: days > 0 ? day + 1 : 0, wonToday };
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
      return `Gave up after ${moveCount(playerMoves)}`;
    case 'move-limit':
      return `Out of moves (${DAILY_MAX_MOVES})`;
    default:
      return `Lost in ${moveCount(playerMoves)}`;
  }
}

/** "Rok daily quest #4 ⭐⭐⭐ Cleared in 23 moves · 4:12 🔥3" or "Rok daily quest #4 ❌ Lost in 31 moves". */
export function shareText(
  attempt: { number: number; status: DailyStatus; ending: DailyEnding; playerMoves: number; timeMs: number },
  streak: number,
): string {
  const head = `Rok daily quest #${attempt.number}`;
  if (attempt.status !== 'won') return `${head} ❌ ${failText(attempt.ending, attempt.playerMoves)}`;
  const fire = streak > 0 ? ` 🔥${streak}` : '';
  const stars = starsText(questStars('won', attempt.playerMoves));
  return `${head} ${stars} Cleared in ${moveCount(attempt.playerMoves)} · ${formatDuration(attempt.timeMs)}${fire}`;
}
