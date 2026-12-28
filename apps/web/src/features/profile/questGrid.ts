import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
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
export const ENDING_TEXT: Record<DailyEnding, MessageDescriptor> = {
  checkmate: msg({ message: 'Checkmate', context: 'quest ending' }),
  'computer-resigned': msg`Bot gave up`,
  checkmated: msg`Checkmated`,
  draw: msg({ message: 'Draw', context: 'game result' }),
  resigned: msg`Gave up`,
  'move-limit': msg`Out of moves`,
};

/** One line for a past quest: "19 moves", "Out of moves", "Missed". */
export function questDayText(i18n: I18n, day: DailyHistoryDay): string {
  switch (day.state) {
    case 'won':
      return day.playerMoves === null ? i18n._(msg`Won`) : i18n._(msg`${plural(day.playerMoves, { one: '# move', other: '# moves' })}`);
    case 'failed':
      return day.ending ? i18n._(ENDING_TEXT[day.ending]) : i18n._(msg`Not this time`);
    case 'playing':
      return i18n._(msg`Playing now`);
    case 'missed':
      return i18n._(msg`Missed`);
    case 'frozen':
      return i18n._(msg`Missed, saved by a streak freeze`);
    case 'today':
      return i18n._(msg`Not played yet`);
  }
}

/** Screen-reader label for a calendar square. */
export function questCellLabel(i18n: I18n, cell: GridCell): string {
  const { day } = cell;
  if (!day) return cell.date;
  const number = day.number;
  if (day.state === 'won') {
    return i18n._(msg`Quest ${number}: ${plural(day.stars ?? 0, { one: '# star', other: '# stars' })}`);
  }
  const text = questDayText(i18n, day);
  return i18n._(msg`Quest ${number}: ${text}`);
}
