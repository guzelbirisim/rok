import { describe, expect, it } from 'vitest';
import type { Army } from './board';
import { type FourGame, newGame } from './game';
import { premoveTargets, premoveToPlay } from './premove';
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

  it('plays a premove only when it is legal on your turn, a promotion as a queen', () => {
    const game = playAll(newGame('ffa'), ['h2h3', 'b7c7', 'g13g12', 'm8l8']);
    const legal = movesOf(game, 'red');
    expect(premoveToPlay(legal, 'h3', 'h4')).toBe('h3h4');
    expect(premoveToPlay(legal, 'h3', 'h5')).toBeNull();
    expect(premoveToPlay(['e7e8q'], 'e7', 'e8')).toBe('e7e8q');
    expect(premoveToPlay(['e10e11q', 'e10e11n'], 'e10', 'e11')).toBe('e10e11q');
  });
});
