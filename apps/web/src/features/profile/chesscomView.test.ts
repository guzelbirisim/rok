import { describe, expect, it } from 'vitest';
import { i18nIn } from '@/lib/i18n/testing';
import { chesscomOpponent, chesscomOutcome, monthLabel, winRate } from './chesscomView';

const en = await i18nIn('en');

const game = (result: '1-0' | '0-1' | '1/2-1/2' | null) => ({
  white: { username: 'Alice', rating: 1500 },
  black: { username: 'bob', rating: 1400 },
  result,
});

describe('chess.com view helpers', () => {
  it('reads outcomes for either side, ignoring case', () => {
    expect(chesscomOutcome(game('1-0'), 'alice')).toBe('win');
    expect(chesscomOutcome(game('1-0'), 'BOB')).toBe('loss');
    expect(chesscomOutcome(game('1/2-1/2'), 'bob')).toBe('draw');
    expect(chesscomOutcome(game(null), 'bob')).toBe('none');
    expect(chesscomOutcome(game('1-0'), 'carol')).toBe('none');
    expect(chesscomOpponent(game(null), 'ALICE').username).toBe('bob');
  });

  it('computes win rates with half points for draws', () => {
    expect(winRate({ win: 3, loss: 1, draw: 0 })).toBe(75);
    expect(winRate({ win: 1, loss: 1, draw: 2 })).toBe(50);
    expect(winRate({ win: 0, loss: 0, draw: 0 })).toBeNull();
  });

  it('labels archive months', () => {
    expect(monthLabel(en, { year: 2025, month: 11 })).toBe('Nov 2025');
    expect(monthLabel(en, { year: 2026, month: 1 })).toBe('Jan 2026');
  });
});
