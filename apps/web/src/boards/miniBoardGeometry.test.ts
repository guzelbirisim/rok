import { describe, expect, it } from 'vitest';
import { DARK_SQUARES_PATH, kingCell, piecesOf, squareCell } from './miniBoardGeometry';

const START = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('piecesOf', () => {
  it("places pieces from White's side", () => {
    const pieces = piecesOf(START, 'white');
    expect(pieces).toHaveLength(32);
    expect(pieces).toContainEqual({ row: 0, col: 0, key: 'bR' });
    expect(pieces).toContainEqual({ row: 7, col: 4, key: 'wK' });
    expect(pieces).toContainEqual({ row: 4, col: 4, key: 'wP' });
  });

  it('turns the board for Black', () => {
    const pieces = piecesOf(START, 'black');
    expect(pieces).toContainEqual({ row: 0, col: 3, key: 'wK' });
    expect(pieces).toContainEqual({ row: 3, col: 3, key: 'wP' });
    expect(pieces).toContainEqual({ row: 7, col: 7, key: 'bR' });
  });

  it('keeps what parses from broken input', () => {
    expect(piecesOf('8/8/8/8/8/8/8/K7x9', 'white')).toEqual([{ row: 7, col: 0, key: 'wK' }]);
    expect(piecesOf('', 'white')).toEqual([]);
  });
});

describe('squareCell and kingCell', () => {
  it('maps squares from either side and ignores drops', () => {
    expect(squareCell('a1', 'white')).toEqual({ row: 7, col: 0 });
    expect(squareCell('a1', 'black')).toEqual({ row: 0, col: 7 });
    expect(squareCell(null, 'white')).toBeNull();
    expect(squareCell('z9', 'white')).toBeNull();
  });

  it('finds the king in check', () => {
    expect(kingCell(piecesOf(START, 'white'), 'black')).toMatchObject({ row: 0, col: 4 });
  });

  it('draws 32 dark squares, a1 among them', () => {
    expect(DARK_SQUARES_PATH.match(/M/g)).toHaveLength(32);
    expect(DARK_SQUARES_PATH).toContain('M0 7h1v1h-1z');
  });
});
