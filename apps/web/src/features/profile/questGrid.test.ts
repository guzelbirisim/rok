import type { DailyHistoryDay } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { i18nIn } from '@/lib/i18n/testing';
import { questCellLabel, questDayText, questWeeks } from './questGrid';

const en = await i18nIn('en');

const day = (number: number, date: string, over: Partial<DailyHistoryDay> = {}): DailyHistoryDay => ({
  number,
  date,
  state: 'won',
  stars: 3,
  ending: 'checkmate',
  playerMoves: 19,
  gameId: 'g',
  ...over,
});

describe('questWeeks', () => {
  // 2026-12-02 is a Wednesday.
  const days = [day(3, '2026-12-02', { state: 'today', stars: null }), day(2, '2026-12-01'), day(1, '2026-11-30', { state: 'missed' })];

  it('puts Monday on top and today in the last column', () => {
    const weeks = questWeeks(days, 2);
    expect(weeks).toHaveLength(2);
    expect(weeks[0]![0]!.date).toBe('2026-11-23');
    const last = weeks[1]!;
    expect(last.map((c) => c.date)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(last[0]!.day?.state).toBe('missed');
    expect(last[2]!.day?.state).toBe('today');
  });

  it('leaves days before the first quest and after today empty', () => {
    const weeks = questWeeks(days, 2);
    expect(weeks[0]!.every((c) => c.day === null)).toBe(true);
    expect(weeks[1]![3]!.day).toBeNull();
  });

  it('is empty without history', () => {
    expect(questWeeks([], 6)).toEqual([]);
  });
});

describe('questDayText', () => {
  it('describes each state', () => {
    expect(questDayText(en, day(1, '2026-12-01'))).toBe('19 moves');
    expect(questDayText(en, day(1, '2026-12-01', { state: 'failed', ending: 'move-limit', stars: 0 }))).toBe('Out of moves');
    expect(questDayText(en, day(1, '2026-12-01', { state: 'missed' }))).toBe('Missed');
    expect(questDayText(en, day(1, '2026-12-01', { state: 'frozen' }))).toBe('Missed, saved by a streak freeze');
  });

  it('labels squares for screen readers', () => {
    expect(questCellLabel(en, { date: '2026-12-01', day: day(7, '2026-12-01', { stars: 2 }) })).toBe('Quest 7: 2 stars');
    expect(questCellLabel(en, { date: '2026-12-01', day: null })).toBe('2026-12-01');
  });
});
