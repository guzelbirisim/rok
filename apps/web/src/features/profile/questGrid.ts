import type { DailyEnding, DailyHistoryDay } from '@rok/shared';

export interface GridCell {
  /** UTC date, YYYY-MM-DD. */
  date: string;
  /** That day's quest; null before the first quest or after today. */
  day: DailyHistoryDay | null;
}

const DAY_MS = 86_400_000;

/**
 * The You screen's quest calendar: `weeks` columns, Monday at the top, the last column holding
 * today's week. `days` is the history list (newest first); its first entry is today.
 */
export function questWeeks(days: readonly DailyHistoryDay[], weeks: number): GridCell[][] {
  const today = days[0]?.date;
  if (!today) return [];
  const byDate = new Map(days.map((d) => [d.date, d]));
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const mondayMs = todayMs - ((new Date(todayMs).getUTCDay() + 6) % 7) * DAY_MS;
  const startMs = mondayMs - (weeks - 1) * 7 * DAY_MS;
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = new Date(startMs + (w * 7 + d) * DAY_MS).toISOString().slice(0, 10);
      return { date, day: date <= today ? (byDate.get(date) ?? null) : null };
    }),
  );
}

/** How a quest ended, in a few words. */
export const ENDING_TEXT: Record<DailyEnding, string> = {
  checkmate: 'Checkmate',
  'computer-resigned': 'Bot gave up',
  checkmated: 'Checkmated',
  draw: 'Draw',
  resigned: 'Gave up',
  'move-limit': 'Out of moves',
};

/** One line for a past quest: "19 moves", "Out of moves", "Missed". */
export function questDayText(day: DailyHistoryDay): string {
  switch (day.state) {
    case 'won':
      return day.playerMoves === null ? 'Won' : `${day.playerMoves} moves`;
    case 'failed':
      return day.ending ? ENDING_TEXT[day.ending] : 'Not this time';
    case 'playing':
      return 'Playing now';
    case 'missed':
      return 'Missed';
    case 'today':
      return 'Not played yet';
  }
}

/** Screen-reader label for a calendar square. */
export function questCellLabel(cell: GridCell): string {
  const { day } = cell;
  if (!day) return cell.date;
  if (day.state === 'won') return `Quest ${day.number}: ${day.stars ?? 0} stars`;
  return `Quest ${day.number}: ${questDayText(day)}`;
}
