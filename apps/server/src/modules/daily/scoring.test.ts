import { describe, expect, it } from 'vitest';
import { materialEdge } from './material';
import { serverRunOf, streakInfo } from './scoring';

describe('streakInfo', () => {
  type Run = { day: number; status: 'won' | 'failed' | 'playing' };
  const won = (day: number): Run => ({ day, status: 'won' });
  const lost = (day: number): Run => ({ day, status: 'failed' });
  const playing = (day: number): Run => ({ day, status: 'playing' });
  const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => won(from + i));

  it('counts days played, win or lose', () => {
    expect(streakInfo([won(3), lost(4), won(5)], 5)).toMatchObject({ days: 3, best: 3, playedToday: true });
    expect(streakInfo([won(1), won(3), lost(4)], 4)).toMatchObject({ days: 2, best: 2 });
    expect(streakInfo([], 1)).toMatchObject({ days: 0, best: 0, freeze: false, freezeIn: 7, playedToday: false });
  });

  it("doesn't break before today is played or while the last runs are in progress", () => {
    expect(streakInfo([won(3), won(4)], 5)).toMatchObject({ days: 2, playedToday: false });
    expect(streakInfo([won(3), won(4), playing(5)], 5).days).toBe(2);
    expect(streakInfo([won(3), playing(4), playing(5)], 5).days).toBe(1);
  });

  it('breaks on a missed day, and on an old run left unfinished until it is finished', () => {
    expect(streakInfo([won(3)], 5)).toMatchObject({ days: 0, best: 1 });
    expect(streakInfo([won(3), playing(4), won(5)], 5)).toMatchObject({ days: 1, best: 1 });
    expect(streakInfo([won(3), lost(4), won(5)], 5).days).toBe(3);
  });

  it('earns a freeze after 7 days played, in a row or not', () => {
    expect(streakInfo(days(1, 6), 6)).toMatchObject({ freeze: false, freezeIn: 1 });
    expect(streakInfo(days(1, 7), 7)).toMatchObject({ freeze: true, freezeIn: 0 });
    expect(streakInfo([...days(1, 3), ...days(5, 8)], 8)).toMatchObject({ days: 4, freeze: true });
  });

  it('spends the freeze on one missed day, which keeps the streak without adding to it', () => {
    const missed = streakInfo(days(1, 7), 9);
    expect(missed).toMatchObject({ days: 7, freeze: false, freezeIn: 7 });
    expect([...missed.frozen]).toEqual([8]);
    expect(streakInfo([...days(1, 7), won(9)], 9)).toMatchObject({ days: 8, best: 8, freezeIn: 6 });
    // Two in a row are one too many.
    expect(streakInfo(days(1, 7), 10)).toMatchObject({ days: 0, best: 7 });
    expect(streakInfo([...days(1, 7), won(10)], 10).days).toBe(1);
  });

  it('holds one freeze at most, and starts earning the next once it is used', () => {
    expect(streakInfo([...days(1, 20), won(22)], 22)).toMatchObject({ days: 21, freeze: false, freezeIn: 6 });
    expect(streakInfo([...days(1, 20), ...days(22, 28)], 28)).toMatchObject({ days: 27, freeze: true });
  });
});

describe('serverRunOf', () => {
  it('counts days someone played, back from today, without breaking on today', () => {
    expect(serverRunOf(new Set([3, 4, 5]), 5)).toEqual({ days: 3, first: 3, playedToday: true });
    expect(serverRunOf(new Set([3, 4]), 5)).toEqual({ days: 2, first: 3, playedToday: false });
    expect(serverRunOf(new Set([1, 2]), 5)).toEqual({ days: 0, first: 0, playedToday: false });
    expect(serverRunOf(new Set(), 1)).toEqual({ days: 0, first: 0, playedToday: false });
  });
});

describe('material', () => {
  it('counts the lead in pawn units', () => {
    expect(materialEdge('6k1/1p6/8/8/8/8/8/R5K1 w - - 0 1', 'white')).toBe(4);
    expect(materialEdge('6k1/8/8/8/8/8/1PP5/1N4K1 w - - 0 1', 'black')).toBe(-5);
  });
});
