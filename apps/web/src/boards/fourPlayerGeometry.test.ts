import { FOUR_ARMIES } from '@chessdc/shared';
import { describe, expect, it } from 'vitest';
import { displayCell, parseUci, SQUARE_NAMES, sidesFor } from './fourPlayerGeometry';

const KINGS = { red: 'h1', blue: 'a7', yellow: 'g14', green: 'n8' } as const;
const QUEENS = { red: 'g1', blue: 'a8', yellow: 'h14', green: 'n7' } as const;

describe('four player board geometry', () => {
  it.each(FOUR_ARMIES)('turns the board so %s sits at the bottom with its queen left of its king', (army) => {
    const king = displayCell(KINGS[army], army)!;
    const queen = displayCell(QUEENS[army], army)!;
    expect(king.row).toBe(13);
    expect(queen).toEqual({ row: 13, col: king.col - 1 });
  });

  it('places every square on its own cell, never in a cut corner', () => {
    for (const army of FOUR_ARMIES) {
      const cells = SQUARE_NAMES.map((s) => displayCell(s, army)!);
      expect(new Set(cells.map((c) => `${c.row},${c.col}`)).size).toBe(160);
      for (const { row, col } of cells) expect((row < 3 || row > 10) && (col < 3 || col > 10)).toBe(false);
    }
  });

  it('seats the next army in turn order on the left', () => {
    expect(sidesFor('blue')).toEqual({ bottom: 'blue', left: 'yellow', top: 'green', right: 'red' });
    const red = sidesFor('red');
    // Blue's king (left side) shows in the leftmost column when Red is at the bottom.
    expect(displayCell(KINGS[red.left], 'red')!.col).toBe(0);
  });

  it('parses moves on the 14x14 board', () => {
    expect(parseUci('e10e11n')).toEqual({ from: 'e10', to: 'e11', promotion: 'n' });
    expect(parseUci('a11a10')).toEqual({ from: 'a11', to: 'a10', promotion: null });
    expect(parseUci('o1o2')).toBeNull();
  });
});
