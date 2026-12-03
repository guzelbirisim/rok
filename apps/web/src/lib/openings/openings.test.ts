import { replayMoves, START_FEN } from '@chessdc/rules';
import { describe, expect, it } from 'vitest';
import { epd, findOpening, type OpeningBook } from './openings';
import book from './openings.json';

function fensOf(moves: string[]): string[] {
  return [START_FEN, ...replayMoves(START_FEN, moves).steps.map((s) => s.fen)];
}

const openings = book as OpeningBook;

describe('findOpening', () => {
  it('ignores move counters', () => {
    expect(epd(START_FEN)).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
  });

  it('finds the deepest named position', () => {
    const found = findOpening(openings, fensOf(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']));
    expect(found).toEqual({ eco: 'C60', name: 'Ruy Lopez', ply: 5 });
  });

  it('keeps the last known name after the game leaves the book', () => {
    const found = findOpening(openings, fensOf(['e2e4', 'c7c5', 'h2h4', 'h7h5', 'a2a3']));
    expect(found?.name).toMatch(/^Sicilian Defense/);
    expect(found?.ply).toBeLessThan(5);
  });

  it('recognizes transpositions', () => {
    const viaD4 = findOpening(openings, fensOf(['d2d4', 'g8f6', 'c2c4', 'e7e6', 'b1c3', 'f8b4']));
    const viaC4 = findOpening(openings, fensOf(['c2c4', 'e7e6', 'b1c3', 'g8f6', 'd2d4', 'f8b4']));
    expect(viaD4).toEqual({ eco: 'E20', name: 'Nimzo-Indian Defense', ply: 6 });
    expect(viaC4).toEqual(viaD4);
  });

  it('returns null when nothing matches', () => {
    expect(findOpening({}, fensOf(['e2e4']))).toBeNull();
  });
});
