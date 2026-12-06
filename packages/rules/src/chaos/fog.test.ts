import { describe, expect, it } from 'vitest';
import { historyFor, viewFor, visibleSquares } from './fog';
import { findMove, play } from './game';
import { BOARD_8 } from './geometry';
import { rulesOf } from './moves';
import { decodeBoard } from './position';
import { fromFen } from './serialize';
import { duelGame, movesOf, playIds, square } from './testing';

const names = (seen: boolean[]) => seen.flatMap((ok, sq) => (ok ? [sq] : [])).length;

describe('fog visibility', () => {
  it('shows your half at the start: own pieces, pushes and knight jumps, nothing beyond rank 4', () => {
    const game = duelGame({ fog: true });
    const seen = visibleSquares(rulesOf(game.config), game.position, 'white');
    expect(names(seen)).toBe(32);
    expect(seen[square(BOARD_8, 'e4')]).toBe(true);
    expect(seen[square(BOARD_8, 'e5')]).toBe(false);
  });

  it('sees along a ray up to and including the first piece', () => {
    const game = fromFen('4k3/8/8/8/1p6/8/8/R3K3 w - - 0 1', { fog: true });
    const seen = visibleSquares(rulesOf(game.config), game.position, 'white');
    expect(seen[square(BOARD_8, 'a8')]).toBe(true);
    expect(seen[square(BOARD_8, 'b4')]).toBe(false);
    const seenWithBlocker = visibleSquares(
      rulesOf(game.config),
      fromFen('4k3/8/8/p7/8/8/8/R3K3 w - - 0 1', { fog: true }).position,
      'white',
    );
    expect(seenWithBlocker[square(BOARD_8, 'a5')]).toBe(true);
    expect(seenWithBlocker[square(BOARD_8, 'a6')]).toBe(false);
  });

  it('sees a blocked pawn’s push square and its capture squares', () => {
    const game = fromFen('4k3/8/8/8/4p3/4P3/8/4K3 w - - 0 1', { fog: true });
    const seen = visibleSquares(rulesOf(game.config), game.position, 'white');
    expect(seen[square(BOARD_8, 'e4')]).toBe(true);
    expect(seen[square(BOARD_8, 'd4')]).toBe(true);
    expect(seen[square(BOARD_8, 'e5')]).toBe(false);
  });

  it('sees past a cannon screen up to its target, and around the edge with the Mole', () => {
    const game = fromFen('4k3/8/8/8/C1p3n1/8/8/W3K3 w - - 0 1', { fog: true });
    const seen = visibleSquares(rulesOf(game.config), game.position, 'white');
    expect(seen[square(BOARD_8, 'f4')]).toBe(true);
    expect(seen[square(BOARD_8, 'g4')]).toBe(true);
    expect(seen[square(BOARD_8, 'h4')]).toBe(false);
    expect(seen[square(BOARD_8, 'h1')]).toBe(true);
  });
});

describe('fog views', () => {
  it('hides the enemy army from players but not from spectators', () => {
    const game = duelGame({ fog: true });
    const white = viewFor(game, 'white');
    expect(white.fogged).toBe(true);
    expect(white.board.split('/').slice(0, 4)).toEqual(['????????', '????????', '????????', '????????']);
    expect(white.board).not.toMatch(/b[A-Z]/);
    expect(white.moves).toHaveLength(20);
    expect(viewFor(game, 'black').moves).toEqual([]);
    const spectator = viewFor(game, null);
    expect(spectator.fogged).toBe(false);
    expect(decodeBoard(BOARD_8, spectator.board)).toEqual(game.position.board);
  });

  it('hides moves made in the dark, in the last move and the move list', () => {
    const game = playIds(duelGame({ fog: true }), ['g1f3']);
    expect(viewFor(game, 'black').lastMove).toEqual({ from: null, to: null });
    expect(viewFor(game, 'white').lastMove).toEqual({ from: square(BOARD_8, 'g1'), to: square(BOARD_8, 'f3') });
    expect(historyFor(game, 'black')).toEqual([{ army: 'white', san: '?' }]);
    expect(historyFor(game, null)).toEqual([{ army: 'white', san: 'Nf3' }]);
  });

  it('hides other pockets', () => {
    const game = playIds(fromFen('4k3/8/8/8/8/8/3p4/4K3[] w - - 0 1', { variant: 'crazyhouse', fog: true }), ['e1d2']);
    const black = viewFor(game, 'black');
    expect(black.armies.find((a) => a.id === 'white')?.pocket).toBeNull();
    expect(viewFor(game, 'white').armies.find((a) => a.id === 'white')?.pocket).toEqual({ p: 1 });
  });

  it('has no check: kings may step into danger, and taking the king wins', () => {
    const game = fromFen('4k3/8/8/8/8/8/3q4/4K3 w - - 0 1', { fog: true });
    expect(movesOf(game)).toContain('e1d1');
    const blunder = play(game, findMove(game, 'e1d1')!);
    expect(blunder.history.at(-1)?.san).toBe('Kd1');
    const over = play(blunder, findMove(blunder, 'd2d1')!);
    expect(over.outcome).toEqual({ winner: 'black', reason: 'kingCaptured' });
    expect(viewFor(over, 'white').fogged).toBe(false);
  });
});
