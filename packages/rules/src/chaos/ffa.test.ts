import { describe, expect, it } from 'vitest';
import { seededRandom } from './config';
import { viewFor } from './fog';
import { type ChaosGame, findMove, legalMoves, moveId, play, randomMove, resign } from './game';
import { BOARD_CROSS, squareName } from './geometry';
import { armyState } from './position';
import { deserialize, serialize } from './serialize';
import { ffaGame, movesOf, playIds, square, withBoard } from './testing';

const at = (game: ChaosGame, name: string) => game.position.board[square(BOARD_CROSS, name)];

describe('free-for-all on the cross board', () => {
  it('seats four armies of 16 and plays clockwise from red', () => {
    const game = ffaGame();
    expect(game.position.board.filter(Boolean)).toHaveLength(64);
    expect(at(game, 'h1')).toEqual({ army: 'red', kind: 'k' });
    expect(at(game, 'a7')).toEqual({ army: 'blue', kind: 'k' });
    expect(at(game, 'g14')).toEqual({ army: 'yellow', kind: 'k' });
    expect(at(game, 'n8')).toEqual({ army: 'green', kind: 'k' });
    expect(legalMoves(game)).toHaveLength(20);
    const after = playIds(game, ['h2h4', 'b7d7', 'g13g11', 'm8k8']);
    expect(after.position.turn).toBe('red');
  });

  it('leaves the fourth seat empty with three players', () => {
    const game = ffaGame({}, ['red', 'blue', 'yellow']);
    expect(game.position.board.some((p) => p?.army === 'green')).toBe(false);
    expect(playIds(game, ['h2h3', 'b7c7', 'g13g12']).position.turn).toBe('red');
  });

  it('has no check: a king may stay attacked', () => {
    const game = withBoard(ffaGame(), { h1: 'rK', h5: 'yR', a7: 'uK', g14: 'yK', n8: 'gK' }, 'red');
    expect(movesOf(game, 'h1')).toContain('h1h2');
  });

  it('knocks out an army whose king is taken, turning its pieces into grey stones', () => {
    let game = withBoard(ffaGame(), { h1: 'rK', d4: 'rQ', a7: 'uK', b7: 'uP', b10: 'uR', g14: 'yK', n8: 'gK' }, 'red');
    game = play(game, findMove(game, 'd4a7')!);
    expect(armyState(game.position, 'blue').out).toEqual({ reason: 'kingCaptured', ply: 1 });
    expect(at(game, 'b7')).toEqual({ army: 'grey', kind: 'p' });
    expect(at(game, 'b10')).toEqual({ army: 'grey', kind: 'r' });
    expect(game.position.turn).toBe('yellow');
    expect(game.outcome).toBeNull();
    // Stones never move but block rays and can be taken.
    game = playIds(game, ['g14g13', 'n8n9']);
    expect(movesOf(game, 'a7')).toContain('a7b7');
    expect(movesOf(game, 'a7')).not.toContain('a7c7');
    expect(legalMoves(game).some((m) => at(game, squareName(BOARD_CROSS, m.from))?.army === 'grey')).toBe(false);
  });

  it('ends when one king is left standing', () => {
    let game = withBoard(ffaGame(), { h1: 'rK', g8: 'rR', a7: 'uK', g14: 'yK', n8: 'gK' }, 'red');
    game = resign(game, 'blue', 'resigned');
    game = resign(game, 'yellow', 'timeout');
    expect(game.position.turn).toBe('red');
    game = play(game, findMove(game, 'g8n8')!);
    expect(game.outcome).toEqual({ winner: 'red', reason: 'lastStanding' });
  });

  it('passes the turn on when the mover resigns', () => {
    const game = resign(ffaGame(), 'red', 'abandoned');
    expect(game.position.turn).toBe('blue');
    expect(at(game, 'h1')).toEqual({ army: 'grey', kind: 'k' });
  });

  it('can knock out two armies with one Atomic explosion', () => {
    let game = withBoard(ffaGame({ variant: 'atomic' }), { h1: 'rK', g1: 'rR', f8: 'uK', g8: 'gP', h8: 'yK', n8: 'gK' }, 'red');
    game = play(game, findMove(game, 'g1g8')!);
    expect(armyState(game.position, 'blue').out?.reason).toBe('exploded');
    expect(armyState(game.position, 'yellow').out?.reason).toBe('exploded');
    expect(game.position.turn).toBe('green');
  });

  it('wraps the Mole along its own sideways axis on the cross rows', () => {
    const game = withBoard(ffaGame({ guests: true }), { h1: 'rK', d1: 'rW', a7: 'uK', g14: 'yK', n8: 'gK' }, 'red');
    // From d1 going left wraps to k1, the far end of red's back rank.
    expect(movesOf(game, 'd1')).toContain('d1k1');
  });

  it('plays a seeded random move for a timed-out army', () => {
    const game = ffaGame();
    const a = randomMove(game, seededRandom(5))!;
    const b = randomMove(game, seededRandom(5))!;
    expect(moveId(game.config, a)).toBe(moveId(game.config, b));
  });

  it('round-trips through serialize with stones on the board', () => {
    let game = withBoard(ffaGame(), { h1: 'rK', d4: 'rQ', a7: 'uK', b7: 'uP', g14: 'yK', n8: 'gK' }, 'red');
    game = play(game, findMove(game, 'd4a7')!);
    const copy = deserialize(serialize(game));
    expect(copy).toEqual(game);
    expect(viewFor(copy, null).board).toContain('xP');
  });
});
