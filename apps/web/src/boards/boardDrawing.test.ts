import { describe, expect, it } from 'vitest';
import { ARROW_COLORS, arrowPoints, colorFor, HIGHLIGHT_COLORS, NO_DRAWING, toggleArrow, toggleHighlight } from './boardDrawing';

describe('toggleHighlight', () => {
  it('highlights, recolors, then clears with the same color', () => {
    const red = toggleHighlight(NO_DRAWING, 'e4', HIGHLIGHT_COLORS.default);
    const green = toggleHighlight(red, 'e4', HIGHLIGHT_COLORS.shift);
    expect(green.highlights).toEqual({ e4: HIGHLIGHT_COLORS.shift });
    expect(toggleHighlight(green, 'e4', HIGHLIGHT_COLORS.shift).highlights).toEqual({});
    expect(NO_DRAWING.highlights).toEqual({});
  });
});

describe('toggleArrow', () => {
  it('draws, recolors, then removes with the same color; the way back is another arrow', () => {
    const there = { startSquare: 'e2', endSquare: 'e4', color: ARROW_COLORS.default };
    const back = { startSquare: 'e4', endSquare: 'e2', color: ARROW_COLORS.default };
    const both = toggleArrow(toggleArrow(NO_DRAWING, there), back);
    expect(both.arrows).toEqual([there, back]);
    const blue = { ...there, color: ARROW_COLORS.alt };
    expect(toggleArrow(both, blue).arrows).toEqual([back, blue]);
    expect(toggleArrow(both, there).arrows).toEqual([back]);
  });
});

describe('colorFor', () => {
  it('swaps red and yellow between squares and arrows, like chess.com', () => {
    const none = { shiftKey: false, ctrlKey: false, altKey: false };
    const ctrl = { ...none, ctrlKey: true };
    expect(colorFor(HIGHLIGHT_COLORS, none)).toBe(HIGHLIGHT_COLORS.default);
    expect(colorFor(HIGHLIGHT_COLORS, ctrl)).toBe('rgb(255 170 0 / 0.8)');
    expect(colorFor(ARROW_COLORS, none)).toBe('rgb(255 170 0)');
    expect(colorFor(ARROW_COLORS, ctrl)).toBe(ARROW_COLORS.ctrl);
  });
});

describe('arrowPoints', () => {
  const at = (x: number, y: number) => ({ x, y });
  it('points straight arrows at the center of the target', () => {
    expect(arrowPoints(at(4.5, 6.5), at(4.5, 4.5)).split(' ')).toHaveLength(7);
    expect(arrowPoints(at(4.5, 6.5), at(4.5, 4.5))).toContain('4.5,4.5');
  });

  it("bends every knight's move: long leg first, tip on the target", () => {
    for (const [dx, dy] of [
      [1, 2],
      [2, 1],
      [-1, 2],
      [-2, 1],
      [1, -2],
      [2, -1],
      [-1, -2],
      [-2, -1],
    ] as const) {
      const points = arrowPoints(at(4, 4), at(4 + dx, 4 + dy)).split(' ');
      expect(points).toHaveLength(9);
      expect(points[4]).toBe(`${4 + dx},${4 + dy}`);
      // It sets off along the long leg.
      const [x, y] = points[0]!.split(',').map(Number) as [number, number];
      const [moved, still] = Math.abs(dx) === 2 ? [x - 4, y - 4] : [y - 4, x - 4];
      expect(Math.abs(moved)).toBeCloseTo(0.36);
      expect(Math.abs(still)).toBeCloseTo(0.11);
    }
  });
});
