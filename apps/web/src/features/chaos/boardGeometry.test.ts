import { BOARD_8, BOARD_CROSS, frameOf, parseSquare, squareAt } from '@rok/rules/chaos';
import { describe, expect, it } from 'vitest';
import { bezelLabels, displayCell, isDarkSquare, squareAtCell } from './boardGeometry';

const sq = (name: string, geo = BOARD_8) => parseSquare(geo, name)!;

describe('displayCell', () => {
  it('puts White at the bottom with a1 bottom left, and turns the board for Black', () => {
    expect(displayCell(BOARD_8, sq('a1'), frameOf('white').forward)).toEqual({ row: 7, col: 0 });
    expect(displayCell(BOARD_8, sq('h8'), frameOf('white').forward)).toEqual({ row: 0, col: 7 });
    expect(displayCell(BOARD_8, sq('a1'), frameOf('black').forward)).toEqual({ row: 0, col: 7 });
    expect(displayCell(BOARD_8, sq('h8'), frameOf('black').forward)).toEqual({ row: 7, col: 0 });
  });

  it("brings each cross army's back rank to the bottom with its lane 0 on the left", () => {
    for (const army of ['red', 'blue', 'yellow', 'green'] as const) {
      const forward = frameOf(army).forward;
      expect(displayCell(BOARD_CROSS, squareAt(army, 0, 0), forward)).toEqual({ row: 13, col: 3 });
      expect(displayCell(BOARD_CROSS, squareAt(army, 7, 0), forward)).toEqual({ row: 13, col: 10 });
      expect(displayCell(BOARD_CROSS, squareAt(army, 0, 1), forward)).toEqual({ row: 12, col: 3 });
    }
  });

  it('is undone by squareAtCell for every square and every army', () => {
    for (const [geo, armies] of [
      [BOARD_8, ['white', 'black']],
      [BOARD_CROSS, ['red', 'blue', 'yellow', 'green']],
    ] as const) {
      for (const army of armies) {
        const forward = frameOf(army).forward;
        for (const square of geo.squares) expect(squareAtCell(geo, displayCell(geo, square, forward), forward)).toBe(square);
      }
    }
  });
});

describe('isDarkSquare', () => {
  it('checkers from a dark a1', () => {
    expect(isDarkSquare(8, sq('a1'))).toBe(true);
    expect(isDarkSquare(8, sq('h1'))).toBe(false);
    expect(isDarkSquare(14, sq('d1', BOARD_CROSS))).toBe(false);
  });
});

describe('bezelLabels', () => {
  it('reads a to h and 8 to 1 for White, mirrored for Black', () => {
    expect(bezelLabels(frameOf('white').forward)).toEqual({ files: [...'abcdefgh'], ranks: [...'87654321'] });
    expect(bezelLabels(frameOf('black').forward)).toEqual({ files: [...'hgfedcba'], ranks: [...'12345678'] });
  });
});
