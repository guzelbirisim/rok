import { describe, expect, it } from 'vitest';
import { expectedScore, levelBand, nextPuzzleLevel, PUZZLE_START_LEVEL, puzzleK, puzzleScore } from './elo';

describe('puzzle Elo', () => {
  it('scores solved, hinted and failed puzzles', () => {
    expect([puzzleScore('solved'), puzzleScore('hint'), puzzleScore('failed')]).toEqual([1, 0.5, 0]);
  });

  it('uses K 40 for the first 30 puzzles, then 20', () => {
    expect(puzzleK(0)).toBe(40);
    expect(puzzleK(29)).toBe(40);
    expect(puzzleK(30)).toBe(20);
  });

  it('moves an even match by half of K', () => {
    expect(expectedScore(600, 600)).toBe(0.5);
    expect(nextPuzzleLevel(PUZZLE_START_LEVEL, 600, 1, 0)).toEqual({ level: 620, delta: 20 });
    expect(nextPuzzleLevel(PUZZLE_START_LEVEL, 600, 0, 0)).toEqual({ level: 580, delta: -20 });
    expect(nextPuzzleLevel(PUZZLE_START_LEVEL, 600, 0.5, 0)).toEqual({ level: 600, delta: 0 });
    expect(nextPuzzleLevel(1200, 1200, 1, 30)).toEqual({ level: 1210, delta: 10 });
  });

  it('gives more for beating a harder puzzle and loses little to a much harder one', () => {
    // 400 points above: expected about 0.09.
    expect(nextPuzzleLevel(800, 1200, 1, 50).delta).toBe(18);
    expect(nextPuzzleLevel(800, 1200, 0, 50).delta).toBe(-2);
    // A hint against an easy puzzle still costs a bit.
    expect(nextPuzzleLevel(800, 600, 0.5, 50).delta).toBe(-5);
  });

  it('never drops below 100', () => {
    expect(nextPuzzleLevel(105, 300, 0, 0).level).toBe(100);
  });

  it('shows progress through the current 100-point band', () => {
    expect(levelBand(812)).toEqual({ from: 800, to: 900, pct: 12 });
    expect(levelBand(600)).toEqual({ from: 600, to: 700, pct: 0 });
  });
});
