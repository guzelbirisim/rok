import { describe, expect, it } from 'vitest';
import { findMove, inCheck, legalMoves, play } from './game';
import { fromFen, toFen } from './serialize';
import { movesOf, playIds } from './testing';

describe('Amazon', () => {
  it('moves like a queen plus a knight', () => {
    const game = fromFen('4k3/8/8/8/3A4/8/8/4K3 w - - 0 1');
    expect(movesOf(game, 'd4')).toHaveLength(27 + 8);
    expect(movesOf(game, 'd4')).toEqual(expect.arrayContaining(['d4e6', 'd4f5', 'd4h8', 'd4d8']));
  });

  it('checks with its knight jump', () => {
    const game = fromFen('4k3/8/3A4/8/8/8/8/4K3 b - - 0 1');
    expect(inCheck(game)).toBe(true);
    // d6 reaches e8 and f7 as a knight and covers d7, d8, e7 and f8 as a queen: mate.
    expect(movesOf(game)).toEqual([]);
  });

  it('can be pinned', () => {
    const game = fromFen('4r1k1/8/8/8/8/8/4A3/4K3 w - - 0 1');
    expect(movesOf(game, 'e2')).toEqual(['e2e3', 'e2e4', 'e2e5', 'e2e6', 'e2e7', 'e2e8']);
  });
});

describe('Cannon', () => {
  it('slides like a rook and captures only by jumping one screen', () => {
    const game = fromFen('4k3/8/8/8/C1p1n2r/8/8/4K3 w - - 0 1');
    const moves = movesOf(game, 'a4');
    // Quiet: b4, a1-a3, a5-a8. No capture of the adjacent-in-line pawn; e4 is taken over the c4 screen.
    expect(moves).toEqual(['a4a1', 'a4a2', 'a4a3', 'a4a5', 'a4a6', 'a4a7', 'a4a8', 'a4b4', 'a4e4']);
  });

  it('uses a piece of either color as its screen', () => {
    const game = fromFen('4k3/8/8/8/C1P1n3/8/8/4K3 w - - 0 1');
    expect(movesOf(game, 'a4')).toContain('a4e4');
  });

  it('gives check over a screen, and blocking needs a second piece', () => {
    const game = fromFen('4k3/8/8/4p3/8/8/8/4C1K1 b - - 0 1');
    expect(inCheck(game)).toBe(true);
    // Pushing the screen keeps one piece between them, so it is still check.
    expect(movesOf(game, 'e5')).toEqual([]);
  });

  it('turns any piece stepping onto its line into a screen against your own king', () => {
    const game = fromFen('4k3/8/8/8/8/2n5/8/4C1K1 b - - 0 1');
    expect(inCheck(game)).toBe(false);
    expect(movesOf(game, 'c3')).toEqual(['c3a2', 'c3a4', 'c3b1', 'c3b5', 'c3d1', 'c3d5']);
  });

  it('round-trips through FEN', () => {
    const fen = '4k3/8/8/8/8/2n5/8/4C1K1 b - - 0 1';
    expect(toFen(fromFen(fen))).toBe(fen);
  });
});

describe('Pac-Man', () => {
  it('wraps around the left and right edges but not top and bottom', () => {
    const game = fromFen('4k3/8/8/8/8/8/8/W3K3 w - - 0 1');
    expect(movesOf(game, 'a1')).toEqual([
      'a1a2',
      'a1a3',
      'a1a4',
      'a1a5',
      'a1a6',
      'a1a7',
      'a1a8',
      'a1b1',
      'a1c1',
      'a1d1',
      'a1f1',
      'a1g1',
      'a1h1',
    ]);
  });

  it('captures around the edge, listing each move once', () => {
    const game = fromFen('4k3/8/8/8/8/8/W6r/4K3 w - - 0 1');
    const moves = movesOf(game, 'a2');
    expect(moves.filter((id) => id === 'a2h2')).toHaveLength(1);
    expect(moves).toHaveLength(6 + 1 + 6 + 1);
  });

  it('gives check through the wrap', () => {
    const game = fromFen('WN5k/8/8/8/8/8/8/4K3 b - - 0 1');
    expect(inCheck(game)).toBe(true);
  });

  it('can be pinned: only moves along the pin line', () => {
    const game = fromFen('4r1k1/8/8/8/8/8/4W3/4K3 w - - 0 1');
    expect(movesOf(game, 'e2')).toEqual(['e2e3', 'e2e4', 'e2e5', 'e2e6', 'e2e7', 'e2e8']);
  });
});

describe('Draughts man', () => {
  it('steps one square diagonally forward', () => {
    expect(movesOf(fromFen('4k3/8/8/8/8/2M5/8/4K3 w - - 0 1'), 'c3')).toEqual(['c3b4', 'c3d4']);
    expect(movesOf(fromFen('4k3/8/8/8/8/2m5/8/K7 b - - 0 1'), 'c3')).toEqual(['c3b2', 'c3d2']);
  });

  it('captures by jumping, forward or back, and chains jumps in one turn', () => {
    const game = fromFen('4k3/8/5p2/8/3n4/2M5/1b6/4K3 w - - 0 1');
    const moves = movesOf(game, 'c3');
    // b2 is jumped backwards onto a1; d4 forward onto e5, then f6 onto g7.
    expect(moves).toEqual(expect.arrayContaining(['c3a1', 'c3e5', 'c3e5g7']));
    const after = play(game, findMove(game, 'c3e5g7')!);
    expect(toFen(after).split(' ')[0]).toBe('4k3/6M1/8/8/8/8/1b6/4K3');
    expect(after.history.at(-1)?.san).toBe('Mc3xe5xg7');
  });

  it('can not jump its own pieces', () => {
    expect(movesOf(fromFen('4k3/8/8/8/3N4/2M5/8/4K3 w - - 0 1'), 'c3')).toEqual(['c3b4']);
  });

  it('can not land on an occupied square', () => {
    expect(movesOf(fromFen('4k3/8/8/4N3/3p4/2M5/8/4K3 w - - 0 1'), 'c3')).toEqual(['c3b4']);
  });

  it('becomes a Draughts king on the last rank', () => {
    const game = fromFen('4k3/1M6/8/8/8/8/8/4K3 w - - 0 1');
    const after = play(game, findMove(game, 'b7a8')!);
    expect(toFen(after).split(' ')[0]).toBe('D~3k3/8/8/8/8/8/8/4K3');
    expect(after.history.at(-1)?.san).toBe('Ma8=D');
  });

  it('promotes after a jump that ends on the last rank', () => {
    const game = fromFen('4k3/2p5/1M6/8/8/8/8/4K3 w - - 0 1');
    const move = legalMoves(game).find((m) => m.path?.length === 1)!;
    expect(move.promotion).toBe('d');
  });

  it('gives check when it could jump the king, even at the end of a chain', () => {
    expect(inCheck(fromFen('8/8/8/3k4/2M5/8/8/4K3 b - - 0 1'))).toBe(true);
    expect(inCheck(fromFen('8/8/4p3/3k4/2M5/8/8/4K3 b - - 0 1'))).toBe(false);
    expect(inCheck(fromFen('8/8/8/8/5k2/8/3p4/2M1K3 b - - 0 1'))).toBe(true);
  });

  it('jumps only once in Atomic, because the capture blows it up', () => {
    const game = fromFen('4k3/8/5p2/8/3n4/2M5/8/4K3 w - - 0 1', { variant: 'atomic' });
    expect(movesOf(game, 'c3')).toEqual(['c3b4', 'c3e5']);
  });

  it('goes to the Crazyhouse pocket as a man, even after promotion', () => {
    let game = fromFen('3d~k3/8/8/8/8/8/8/3QK3[] w - - 0 1', { variant: 'crazyhouse' });
    game = playIds(game, ['d1d8']);
    expect(game.position.armies[0]!.pocket).toEqual({ m: 1 });
    game = playIds(game, ['e8d8']);
    expect(game.position.armies[1]!.pocket).toEqual({ q: 1 });
    // Like pawns, men can't be dropped on the first or last rank.
    const drops = movesOf(game).filter((id) => id.startsWith('M@'));
    expect(drops).toHaveLength(64 - 16);
  });
});

describe('Draughts king', () => {
  it('steps and jumps in every diagonal direction', () => {
    const game = fromFen('4k3/8/8/2p5/3D4/8/8/4K3 w - - 0 1');
    expect(movesOf(game, 'd4')).toEqual(['d4b6', 'd4c3', 'd4e3', 'd4e5']);
  });
});
