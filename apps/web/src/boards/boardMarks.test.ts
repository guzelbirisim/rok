import { describe, expect, it } from 'vitest';
import { allSquares, boxEdges, squareAtXY, squareXY } from './boardMarks';

describe('squareXY', () => {
  it('maps squares for both orientations', () => {
    expect(squareXY('a1', 'white')).toEqual({ x: 0, y: 7 });
    expect(squareXY('h8', 'white')).toEqual({ x: 7, y: 0 });
    expect(squareXY('a1', 'black')).toEqual({ x: 7, y: 0 });
    expect(squareXY('e4', 'black')).toEqual({ x: 3, y: 3 });
    expect(squareXY('i1', 'white')).toBeNull();
    expect(squareXY('a9', 'white')).toBeNull();
  });

  it('finds the square back from its cell', () => {
    for (const side of ['white', 'black'] as const)
      for (const { square, x, y } of allSquares(side)) expect(squareAtXY(x, y, side)).toBe(square);
  });
});

describe('boxEdges', () => {
  it('outlines one square with four edges', () => {
    expect(boxEdges(['a8'], 'white')).toHaveLength(4);
  });

  it('drops the inner edges of a block', () => {
    // A 2x2 block has a perimeter of 8 unit edges.
    expect(boxEdges(['a8', 'b8', 'a7', 'b7'], 'white')).toHaveLength(8);
    // An L of three squares has 8 too.
    expect(boxEdges(['a1', 'b1', 'a2'], 'white')).toHaveLength(8);
  });

  it('ignores bad squares and duplicates', () => {
    expect(boxEdges(['zz', 'a8', 'a8'], 'white')).toHaveLength(4);
  });
});

describe('allSquares', () => {
  it('lists 64 distinct cells', () => {
    const all = allSquares('white');
    expect(all).toHaveLength(64);
    expect(new Set(all.map((s) => `${s.x},${s.y}`)).size).toBe(64);
  });
});
