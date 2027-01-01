import { describe, expect, it } from 'vitest';
import { type Army, type Board, parseSquare } from './board';
import { type FourGame, newGame } from './game';
import { premovedBoard, premoveTargets, premoveToPlay } from './premove';
import { gameWith, movesOf, playAll } from './testing';

const from = (game: FourGame, army: Army, square: string) =>
  premoveTargets(game.board, army)
    .filter((t) => t.from === square)
    .map((t) => t.to)
    .sort();

describe('4 Player Chess premoves', () => {
  it('offers moves by how pieces move, ignoring blockers, on every side of the cross', () => {
    const game = newGame('ffa');
    expect(from(game, 'red', 'h2')).toEqual(['g3', 'h3', 'h4', 'i3']);
    expect(from(game, 'blue', 'b7')).toEqual(['c6', 'c7', 'c8', 'd7']);
    // The queen sees through her own pawns: whatever is in the way may be gone by her turn.
    expect(from(game, 'red', 'g1')).toContain('g12');
    expect(from(game, 'red', 'g1')).toContain('a7');
    // Castling targets while king and rooks are home.
    expect(from(game, 'red', 'h1')).toEqual(['f1', 'g1', 'g2', 'h2', 'i1', 'i2', 'j1']);
  });

  it('never leaves the cross: cut corners stop a slide', () => {
    const game = gameWith({ e4: 'rB', h1: 'rK', a7: 'bK', g14: 'yK', n8: 'gK' });
    expect(from(game, 'red', 'e4')).not.toContain('c2');
    expect(from(game, 'red', 'e4')).toContain('d3');
  });

  it('stacks premoves: castling brings the rook, pawns become queens where the variant promotes', () => {
    const at = (board: Board, square: string) => board[parseSquare(square)!]?.type ?? null;
    const start = newGame('ffa').board;
    const castled = premovedBoard(start, 'red', [{ from: 'h1', to: 'j1' }], 'ffa');
    expect([at(castled, 'h1'), at(castled, 'i1'), at(castled, 'j1'), at(castled, 'k1')]).toEqual([null, 'r', 'k', null]);
    // Blue's back line runs up the a file, its king on a7.
    const blue = premovedBoard(start, 'blue', [{ from: 'a7', to: 'a5' }], 'ffa');
    expect([at(blue, 'a4'), at(blue, 'a5'), at(blue, 'a6'), at(blue, 'a7')]).toEqual([null, 'k', 'r', null]);

    const walk = [
      { from: 'h2', to: 'h7' },
      { from: 'h7', to: 'h8' },
    ];
    expect(at(premovedBoard(start, 'red', walk, 'ffa'), 'h8')).toBe('q');
    expect(at(premovedBoard(start, 'red', walk, 'teams'), 'h8')).toBe('p');
    // Another army's piece never moves, even when it took the premoved one.
    expect(premovedBoard(start, 'red', [{ from: 'b7', to: 'c7' }], 'ffa')).toEqual(start);
  });

  it('plays a premove only when it is legal on your turn, a promotion as a queen', () => {
    const game = playAll(newGame('ffa'), ['h2h3', 'b7c7', 'g13g12', 'm8l8']);
    const legal = movesOf(game, 'red');
    expect(premoveToPlay(legal, 'h3', 'h4')).toBe('h3h4');
    expect(premoveToPlay(legal, 'h3', 'h5')).toBeNull();
    expect(premoveToPlay(['e7e8q'], 'e7', 'e8')).toBe('e7e8q');
    expect(premoveToPlay(['e10e11q', 'e10e11n'], 'e10', 'e11')).toBe('e10e11q');
  });
});
