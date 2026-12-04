import { START_FEN } from '@rok/rules';
import { describe, expect, it } from 'vitest';
import { epdOf, loadBook } from './lines';
import { bookPart, findDeviation, lineCards, repertoireTree } from './repertoire';

const ITALIAN = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6'];
const inBook = (moves: readonly string[]) => loadBook().inBook(moves);

describe('lineCards', () => {
  it('makes one card per own move, keyed by the position before it', () => {
    const white = lineCards(ITALIAN, 'white');
    expect(white.map((c) => c.san)).toEqual(['e4', 'Nf3', 'Bc4', 'c3']);
    expect(white[0]?.epd).toBe(epdOf(START_FEN));
    expect(lineCards(ITALIAN, 'black').map((c) => c.san)).toEqual(['e5', 'Nc6', 'Bc5', 'Nf6']);
  });

  it('rejects illegal lines', () => {
    expect(() => lineCards(['e2e4', 'e2e4'], 'white')).toThrow();
  });
});

describe('bookPart', () => {
  it('keeps a game up to its first non-book move, ending on an own move', () => {
    // 4.Ng5 is book (Fried Liver territory), 4...h6 is not.
    const game = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'h7h6', 'g5f7'];
    expect(bookPart(game, 'white', inBook)).toEqual(game.slice(0, 7));
    expect(bookPart(game, 'black', inBook)).toEqual(game.slice(0, 6));
  });

  it('stops after 12 own moves', () => {
    const always = () => true;
    const moves = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const long = Array.from({ length: 10 }, () => moves).flat();
    expect(bookPart(long, 'white', always)).toHaveLength(23);
    expect(bookPart(long, 'black', always)).toHaveLength(24);
  });

  it('returns nothing for a game that leaves the book at once', () => {
    expect(bookPart(['h2h4', 'a7a5', 'h4h5'], 'white', () => false)).toEqual([]);
  });
});

describe('findDeviation', () => {
  const tree = repertoireTree([ITALIAN], 'white');

  it('spots the player leaving their own line', () => {
    const game = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'];
    expect(findDeviation(game, 'white', tree)).toMatchObject({ kind: 'left-line', ply: 4, expected: 'f1c4' });
  });

  it('spots an opponent move the repertoire does not cover', () => {
    const game = ['e2e4', 'e7e5', 'g1f3', 'd7d6', 'd2d4', 'e5d4'];
    expect(findDeviation(game, 'white', tree)).toMatchObject({ kind: 'uncovered', ply: 4 });
  });

  it('works for Black too', () => {
    const black = repertoireTree([ITALIAN], 'black');
    expect(findDeviation(['e2e4', 'e7e6', 'd2d4'], 'black', black)).toMatchObject({ kind: 'left-line', ply: 1, expected: 'e7e5' });
    expect(findDeviation(['d2d4', 'd7d5', 'c2c4'], 'black', black)).toMatchObject({ kind: 'uncovered', ply: 1 });
  });

  it('is quiet when the game follows the line past its end, or transposes back in', () => {
    expect(findDeviation([...ITALIAN, 'd2d3', 'd7d6', 'a2a4'], 'white', tree)).toBeNull();
    const twoLines = repertoireTree([ITALIAN, ['e2e4', 'b8c6', 'g1f3', 'e7e5']], 'white');
    // 1.e4 e5 2.Nf3 Nc6 reached by 1...Nc6 2.Nf3 e5: covered by the first line.
    expect(findDeviation(['e2e4', 'b8c6', 'g1f3', 'e7e5', 'f1c4', 'f8c5'], 'white', twoLines)).toBeNull();
  });

  it('ignores players without lines for that color', () => {
    expect(findDeviation(['e2e4', 'e7e5'], 'white', repertoireTree([], 'white'))).toBeNull();
  });
});
