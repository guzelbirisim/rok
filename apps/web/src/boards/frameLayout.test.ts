import { describe, expect, it } from 'vitest';
import {
  boardSizeFor,
  COMPACT_INFO_MIN,
  fitBoardWithRails,
  heightLeft,
  MIN_BOARD,
  RAIL_PAD,
  RAIL_PIECE,
  type RailFit,
  railPiece,
  railSpacing,
  railsAcross,
  SLIM_RAIL,
} from './frameLayout';

describe('boardSizeFor', () => {
  it('uses the short side of the box', () => {
    expect(boardSizeFor(360, 500, false)).toBe(360);
    expect(boardSizeFor(900, 480.6, false)).toBe(480);
  });

  it('leaves room for the info column in picture-in-picture', () => {
    expect(boardSizeFor(400, 225, true)).toBe(225);
    expect(boardSizeFor(300, 225, true)).toBe(300 - COMPACT_INFO_MIN);
  });

  it('never goes below a usable board', () => {
    expect(boardSizeFor(90, 60, false)).toBe(MIN_BOARD);
    expect(boardSizeFor(0, 0, true)).toBe(MIN_BOARD);
  });
});

describe('heightLeft', () => {
  it('subtracts every stacked row and its gap', () => {
    expect(heightLeft(600, [56, 56, 40], 8)).toBe(600 - 152 - 24);
  });

  it('is the whole column without rows', () => {
    expect(heightLeft(500, [], 8)).toBe(500);
  });
});

describe('railPiece', () => {
  it('is about 60% of a square, within readable bounds', () => {
    expect(railPiece(400)).toBe(30);
    expect(railPiece(200)).toBe(RAIL_PIECE.min);
    expect(railPiece(900)).toBe(RAIL_PIECE.max);
  });
});

describe('fitBoardWithRails', () => {
  /** How tall the board and its rails stack up. */
  const tall = (fit: RailFit) => (fit.axis === 'end' ? fit.size + 2 * (fit.piece + fit.pad + fit.gap) : fit.size);

  it('puts the rails along the sides of a short, wide box without shrinking the board', () => {
    const fit = fitBoardWithRails(540, 451);
    expect(fit).toMatchObject({ axis: 'side', size: 451, piece: RAIL_PIECE.max, pad: RAIL_PAD });
    expect(railsAcross(fit)).toBeLessThanOrEqual(540);
  });

  it('slims the rails above and below a phone board down to the spare height, so the board keeps its size', () => {
    // The computer game on a 360x640 phone: the board's column is 328 wide with 368 of height left.
    const fit = fitBoardWithRails(328, 368);
    expect(fit).toMatchObject({ axis: 'end', size: 328, piece: SLIM_RAIL.min, pad: SLIM_RAIL.pad });
    expect(tall(fit)).toBeLessThanOrEqual(368);
  });

  it('lets rails above and below grow with the spare height, up to the size side rails would have', () => {
    const fit = fitBoardWithRails(310, 479);
    expect(fit).toMatchObject({ axis: 'end', size: 310, piece: railPiece(310) });
    expect(tall(fit)).toBeLessThanOrEqual(479);
  });

  it('gives up only a little of a phone board with no spare height, and both rails still fit', () => {
    const fit = fitBoardWithRails(328, 285);
    expect(fit.axis).toBe('side');
    expect(railsAcross(fit)).toBeLessThanOrEqual(328);
    expect(fit.size).toBeGreaterThanOrEqual(285 * 0.92);
  });

  it('lets side rails reach into the gaps between columns', () => {
    const tight = fitBoardWithRails(560, 500);
    const roomy = fitBoardWithRails(560, 500, 20);
    expect(roomy).toMatchObject({ axis: 'side', size: 500 });
    expect(roomy.size).toBeGreaterThan(tight.size);
    expect(railsAcross(roomy)).toBeLessThanOrEqual(560 + 40);
  });

  it('never goes below a usable board', () => {
    expect(fitBoardWithRails(40, 40).size).toBe(MIN_BOARD);
  });
});

describe('railSpacing', () => {
  it('overlaps pieces of a kind by the natural step when there is room', () => {
    expect(railSpacing([2, 1, 0, 0, 0], 400, 20)).toEqual({ step: 12, gap: 5 });
  });

  it('squeezes a full rail so every piece and the chip fit', () => {
    const piece = 20;
    const groups = [8, 2, 2, 2, 1];
    const { step, gap } = railSpacing(groups, 200, piece, 22);
    const used = 5 * piece + 10 * step + 4 * gap + 22 + gap;
    expect(step).toBeLessThan(12);
    expect(used).toBeLessThanOrEqual(200);
  });

  it('never stacks pieces so tight they hide each other', () => {
    expect(railSpacing([8, 2, 2, 2, 1], 60, 20).step).toBe(4);
  });
});
