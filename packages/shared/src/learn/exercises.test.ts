import { describe, expect, it } from 'vitest';
import { type GuessPly, guessHit, levelStars, scoreGuess } from './exercises';

const ply: GuessPly = {
  ply: 12,
  played: 'f3b3',
  win: 80,
  top: [
    { uci: 'f3b3', san: 'Qb3', win: 80 },
    { uci: 'c4f7', san: 'Bxf7+', win: 77 },
    { uci: 'b1c3', san: 'Nc3', win: 70 },
    { uci: 'h2h3', san: 'h3', win: 69.9 },
  ],
};

describe('scoreGuess', () => {
  it('scores each threshold', () => {
    expect(scoreGuess(ply, 'f3b3')).toEqual({ points: 5, label: 'exact' });
    expect(scoreGuess(ply, 'c4f7')).toEqual({ points: 3, label: 'just-as-good' });
    expect(scoreGuess(ply, 'b1c3')).toEqual({ points: 2, label: 'close' });
    expect(scoreGuess(ply, 'h2h3')).toEqual({ points: 0, label: 'miss' });
    expect(scoreGuess(ply, 'a2a4')).toEqual({ points: 0, label: 'miss' });
  });

  it('counts close or better as a hit', () => {
    expect(guessHit(scoreGuess(ply, 'b1c3'))).toBe(true);
    expect(guessHit(scoreGuess(ply, 'h2h3'))).toBe(false);
  });
});

describe('levelStars', () => {
  it('gives no stars below 70% and 1 to 3 from there', () => {
    expect(levelStars(6, 10)).toBe(0);
    expect(levelStars(7, 10)).toBe(1);
    expect(levelStars(8, 10)).toBe(2);
    expect(levelStars(9, 10)).toBe(3);
    expect(levelStars(5, 6)).toBe(2);
    expect(levelStars(4, 6)).toBe(0);
    expect(levelStars(0, 0)).toBe(0);
  });
});
