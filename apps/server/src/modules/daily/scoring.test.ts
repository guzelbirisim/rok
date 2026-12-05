import { describe, expect, it } from 'vitest';
import { materialEdge } from './material';
import { bestStreakOf, botHealthOf, isLostFor, safetyCatch, scoreCp, serverRunOf, streakOf } from './scoring';

describe('isLostFor', () => {
  it('counts -10 or worse and any mate against the computer', () => {
    expect(isLostFor({ cp: -1000 })).toBe(true);
    expect(isLostFor({ cp: -999 })).toBe(false);
    expect(isLostFor({ mate: -7 })).toBe(true);
    expect(isLostFor({ mate: 0 })).toBe(true);
    expect(isLostFor({ mate: 3 })).toBe(false);
    expect(isLostFor(undefined)).toBe(false);
  });
});

describe('streakOf', () => {
  const won = (day: number) => ({ day, status: 'won' as const });

  it('counts consecutive wins up to today', () => {
    expect(streakOf([won(3), won(4), won(5)], 5)).toBe(3);
    expect(streakOf([won(1), won(3), won(4)], 4)).toBe(2);
  });

  it("doesn't break before today is played or while a day is in progress", () => {
    expect(streakOf([won(3), won(4)], 5)).toBe(2);
    expect(streakOf([won(3), won(4), { day: 5, status: 'playing' }], 5)).toBe(2);
    expect(streakOf([won(3), { day: 4, status: 'playing' }, { day: 5, status: 'playing' }], 5)).toBe(1);
  });

  it('breaks on a fail or a skipped day', () => {
    expect(streakOf([won(3), won(4), { day: 5, status: 'failed' }], 5)).toBe(0);
    expect(streakOf([won(3)], 5)).toBe(0);
    expect(streakOf([], 1)).toBe(0);
  });
});

describe('bestStreakOf', () => {
  it('finds the longest run of won days', () => {
    const won = (day: number) => ({ day, status: 'won' as const });
    expect(bestStreakOf([])).toBe(0);
    expect(bestStreakOf([won(5), won(1), won(2), won(3), { day: 4, status: 'failed' }, won(6)])).toBe(3);
    expect(bestStreakOf([won(1), won(3), won(5)])).toBe(1);
  });
});

describe('serverRunOf', () => {
  it('counts days someone won, back from today, without breaking on today', () => {
    expect(serverRunOf(new Set([3, 4, 5]), 5)).toEqual({ days: 3, first: 3, wonToday: true });
    expect(serverRunOf(new Set([3, 4]), 5)).toEqual({ days: 2, first: 3, wonToday: false });
    expect(serverRunOf(new Set([1, 2]), 5)).toEqual({ days: 0, first: 0, wonToday: false });
    expect(serverRunOf(new Set(), 1)).toEqual({ days: 0, first: 0, wonToday: false });
  });
});

describe('bot health', () => {
  it('maps scores to the bot winning chances', () => {
    expect(scoreCp({ cp: -120 })).toBe(-120);
    expect(scoreCp({ mate: 3 })).toBe(10_000);
    expect(scoreCp({ mate: 0 })).toBe(-10_000);
    expect(botHealthOf(0)).toBe(50);
    expect(botHealthOf(-10_000)).toBe(2);
    expect(botHealthOf(-500)).toBeLessThan(20);
  });
});

describe('safetyCatch', () => {
  it('catches a new forced mate for the computer or a blunder-sized jump in its chances', () => {
    expect(safetyCatch(-600, { mate: 4 })).toBe('mate');
    expect(safetyCatch(-600, { cp: 100 })).toBe('blunder');
    expect(safetyCatch(-300, { cp: 300 })).toBe('blunder');
  });

  it('lets smaller slips, still-winning trades and lost causes through', () => {
    // Down a piece but still far ahead (bot -1200 to -800).
    expect(safetyCatch(-1200, { cp: -800 })).toBeNull();
    expect(safetyCatch(-600, { cp: -350 })).toBeNull();
    expect(safetyCatch(-600, { cp: -700 })).toBeNull();
    // The computer already had its mate.
    expect(safetyCatch(10_000, { mate: 2 })).toBeNull();
  });
});

describe('material', () => {
  it('counts the lead in pawn units', () => {
    expect(materialEdge('6k1/1p6/8/8/8/8/8/R5K1 w - - 0 1', 'white')).toBe(4);
    expect(materialEdge('6k1/8/8/8/8/8/1PP5/1N4K1 w - - 0 1', 'black')).toBe(-5);
  });
});
