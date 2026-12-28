import { type EngineScore, winPercent } from '@rok/rules';
import { DAILY_RESIGN_EVAL, type DailySafetyCatch, type DailyStatus } from '@rok/shared';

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

/** Win% the computer has to gain from one player move before the safety net steps in: a game thrown away, not every blunder. */
const SAFETY_NET_JUMP = 30;

/**
 * Whether the safety net stops the player's move: the computer's honest look after it (`after`, its
 * side) finds a forced mate it didn't have, or its winning chances jumped by
 * `SAFETY_NET_JUMP` since its last look (`beforeBotCp`). That last look came before its
 * own reply, which can only have made its position worse, so the jump never overstates the player's
 * mistake: no false alarms, at the price of missing some blunders after a weak reply.
 */
export function safetyCatch(beforeBotCp: number, after: EngineScore): Exclude<DailySafetyCatch, 'draw'> | null {
  if ('mate' in after && after.mate > 0) return beforeBotCp >= MATE_CP ? null : 'mate';
  return botHealthOf(scoreCp(after)) - botHealthOf(beforeBotCp) >= SAFETY_NET_JUMP ? 'blunder' : null;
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
