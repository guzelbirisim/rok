import { describe, expect, it } from 'vitest';
import { filledBars, levelPassed, skillLock, trainingLevel } from './levels';
import { pieceMoves } from './pieceMoves';
import { see } from './see';
import { checkpointStars, collectMistakes, drillStars, lessonStars, unitStars } from './stars';

describe('see', () => {
  it('wins a free piece', () => {
    // Rook takes an undefended knight.
    expect(see('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1d5')).toBe(3);
  });

  it('scores an equal trade as zero', () => {
    // Knight takes a knight defended by a pawn.
    expect(see('4k3/8/4p3/3n4/8/4N3/8/4K3 w - - 0 1', 'e3d5')).toBe(0);
  });

  it('sees a losing capture', () => {
    // Queen takes a pawn defended by a pawn: wins 1, loses 9.
    expect(see('4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1', 'd1d5')).toBe(-8);
  });

  it('counts x-rays behind the first attacker', () => {
    // Two white rooks stacked on the d-file vs one black rook defending a knight: RxN, RxR, RxR wins a knight.
    expect(see('3rk3/8/8/3n4/8/8/3R4/3RK3 w - - 0 1', 'd2d5')).toBe(3);
    // Without the second rook the trade costs the exchange: knight for rook.
    expect(see('3rk3/8/8/3n4/8/8/3R4/4K3 w - - 0 1', 'd2d5')).toBe(-2);
  });

  it('lets the defender stop recapturing when it would lose', () => {
    // Pawn takes a knight defended by a queen; queen won't recapture into a second pawn.
    expect(see('4k3/8/3q4/3n4/2P1P3/8/8/4K3 w - - 0 1', 'c4d5')).toBe(3);
  });

  it('never lets a king capture into a covered square', () => {
    // Rook takes a pawn next to the black king, but a white bishop covers d7: the king can't recapture.
    expect(see('4k3/3p4/8/8/8/7B/8/3RK3 w - - 0 1', 'd1d7')).toBe(1);
  });
});

describe('pieceMoves', () => {
  it('moves each piece from the middle of an empty board', () => {
    expect(pieceMoves('R', 'd4')).toHaveLength(14);
    expect(pieceMoves('B', 'd4')).toHaveLength(13);
    expect(pieceMoves('Q', 'd4')).toHaveLength(27);
    expect(pieceMoves('K', 'd4')).toHaveLength(8);
    expect(pieceMoves('N', 'd4')).toEqual(['b3', 'b5', 'c2', 'c6', 'e2', 'e6', 'f3', 'f5']);
  });

  it('handles corners: the canvas knight on b1', () => {
    expect(pieceMoves('N', 'b1')).toEqual(['a3', 'c3', 'd2']);
    expect(pieceMoves('K', 'a1')).toEqual(['a2', 'b1', 'b2']);
  });

  it('stops slides at blocked squares', () => {
    expect(pieceMoves('R', 'a1', ['a4', 'c1'])).toEqual(['a2', 'a3', 'b1']);
    expect(pieceMoves('N', 'b1', ['c3'])).toEqual(['a3', 'd2']);
  });

  it('moves pawns one square, or two from the second rank', () => {
    expect(pieceMoves('P', 'e2')).toEqual(['e3', 'e4']);
    expect(pieceMoves('P', 'e3')).toEqual(['e4']);
    expect(pieceMoves('P', 'e2', ['e3'])).toEqual([]);
    expect(pieceMoves('P', 'e2', ['e4'])).toEqual(['e3']);
    expect(pieceMoves('P', 'e8')).toEqual([]);
  });

  it('rejects bad squares', () => {
    expect(() => pieceMoves('R', 'i9')).toThrow();
  });
});

describe('stars', () => {
  it('takes one star per mistake, never below 1', () => {
    expect([0, 1, 2, 3, 9].map(lessonStars)).toEqual([3, 2, 1, 1, 1]);
  });

  it('counts collect jumps beyond par, at most two', () => {
    expect(collectMistakes(3, 3)).toBe(0);
    expect(collectMistakes(4, 3)).toBe(1);
    expect(collectMistakes(12, 3)).toBe(2);
  });

  it('grades checkpoints', () => {
    expect([6, 5, 4, 3, 0].map(checkpointStars)).toEqual([3, 2, 1, 0, 0]);
  });

  it('grades drills against par (queen mate, par 10)', () => {
    expect(drillStars(true, 10, 10)).toBe(3);
    expect(drillStars(true, 16, 10)).toBe(2);
    expect(drillStars(true, 17, 10)).toBe(1);
    expect(drillStars(false, 5, 10)).toBe(0);
  });

  it('shows unit stars only when every lesson is done, rounded down', () => {
    expect(unitStars([3, 3, 3, 3, 3, 3])).toBe(3);
    expect(unitStars([3, 2, 2, 2, 2, 2])).toBe(2);
    expect(unitStars([3, 3, 3, 0, 0, 0])).toBeNull();
    expect(unitStars([])).toBeNull();
  });
});

describe('levels', () => {
  it('passes a level at 70%', () => {
    expect(levelPassed(7, 10)).toBe(true);
    expect(levelPassed(6, 10)).toBe(false);
    expect(levelPassed(0, 0)).toBe(false);
  });

  it('fills bars from level 1 without gaps', () => {
    expect(filledBars([])).toBe(0);
    expect(filledBars([1, 2, 3])).toBe(3);
    expect(filledBars([1, 3])).toBe(1);
    expect(filledBars([2])).toBe(0);
    expect(filledBars([1, 2, 3, 4, 5])).toBe(5);
  });

  it('opens skills 1 to 3 with Advanced training and skill 4 after the three above reach level 3', () => {
    expect(skillLock({ index: 1 }, false, [])).toBe('locked');
    expect(skillLock({ index: 3 }, true, [])).toBe('open');
    expect(skillLock({ index: 4 }, true, [3, 3, 2])).toBe('locked');
    expect(skillLock({ index: 4 }, true, [3, 4, 5])).toBe('open');
    expect(skillLock({ index: 4, later: true }, true, [5, 5, 5])).toBe('later');
  });

  it('halves the bars for the training level (canvas: 24 bars give 12)', () => {
    expect(trainingLevel(24)).toBe(12);
    expect(trainingLevel(25)).toBe(12);
    expect(trainingLevel(0)).toBe(0);
  });
});
