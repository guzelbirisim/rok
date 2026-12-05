import { describe, expect, it } from 'vitest';
import { parseSquare } from './board';
import { canClaim, claim, isInCheck, newGame, resign } from './game';
import { gameWith, movesOf, playAll } from './testing';

const KINGS = { h1: 'rK', a7: 'bK', g14: 'yK', n8: 'gK' };
const never = () => {
  throw new Error('no walking king should move');
};

describe('turns', () => {
  it('goes clockwise from Red', () => {
    const game = playAll(newGame('ffa'), ['h2h3', 'b7c7', 'g13g12', 'm8l8']);
    expect(game.turn).toBe('red');
    expect(game.ply).toBe(4);
    expect(game.lastMove).toEqual({ army: 'green', from: expect.any(Number), to: expect.any(Number) });
  });

  it('starts a 1v1v1 with an open corner: the empty seat has no pieces and is skipped', () => {
    const game = newGame('ffa', ['blue']);
    expect(game.board.some((p) => p?.army === 'blue')).toBe(false);
    expect(game.board.filter(Boolean)).toHaveLength(48);
    expect(game.players.blue).toEqual({ status: 'out', reason: 'empty', points: 0 });
    expect(movesOf(game, 'blue')).toEqual([]);
    const round = playAll(game, ['h2h3', 'g13g12', 'm8l8']);
    expect([round.turn, round.ply]).toEqual(['red', 3]);
    // Nothing guards Red's left flank now: the queen walks straight across the open corner.
    const after = playAll(round, ['f2f3', 'i13i12', 'm10l10', 'g1a7']);
    expect(after.board[parseSquare('a7')!]).toMatchObject({ army: 'red', type: 'q' });
    expect(after.turn).toBe('yellow');
  });

  it('ends a 1v1v1 when one of the three is left and ranks the three by points', () => {
    let game = newGame('ffa', ['green']);
    game = resign(game, 'blue', 'resigned', () => 0);
    expect(game.outcome).toBeNull();
    game = resign(game, 'yellow', 'timeout', () => 0);
    // Red is last: 20 for each walking king (Blue and Yellow), Green's empty seat never scores or wins.
    expect(game.players.red.points).toBe(40);
    expect(game.outcome).toEqual({ winners: ['red'], reason: 'timeout', draw: false, loser: 'yellow' });
  });

  it('cannot start with fewer than two armies or with empty seats in teams', () => {
    expect(() => newGame('ffa', ['blue', 'yellow', 'green'])).toThrow();
    expect(() => newGame('teams', ['blue'])).toThrow();
  });
});

describe('free-for-all points', () => {
  it('scores captures of live pieces, 1 for a promoted queen, 0 for grey pieces', () => {
    const game = gameWith({ ...KINGS, e5: 'rQ', e9: 'gN', g7: 'bQ+', e4: 'yR', d5: 'gB' }, { status: { yellow: 'out' } });
    expect(playAll(game, ['e5e9']).players.red.points).toBe(3);
    expect(playAll(game, ['e5g7']).players.red.points).toBe(1);
    expect(playAll(game, ['e5e4']).players.red.points).toBe(0);
    expect(playAll(game, ['e5d5']).players.red.points).toBe(5);
  });

  it('checkmates at once, eliminates the mated army and gives 20', () => {
    const game = gameWith({ h1: 'rK', d10: 'rR', b11: 'rR', a4: 'bK', g14: 'yK', n8: 'gK', e6: 'bP' });
    const after = playAll(game, ['d10a10']);
    expect(after.players.blue).toEqual({ status: 'out', reason: 'checkmated', points: 0 });
    expect(after.players.red.points).toBe(20);
    expect(after.turn).toBe('yellow');
    expect(after.events).toContainEqual({ kind: 'out', ply: 1, army: 'blue', reason: 'checkmated', by: 'red' });
    // The mated army stays on the board as grey obstacles.
    expect(movesOf(after, 'blue')).toEqual([]);
    expect(after.board.filter((p) => p?.army === 'blue')).toHaveLength(2);
  });

  it('gives 5 for checking two kings with one move, 1 when it is a queen', () => {
    const kings = { h1: 'rK', a8: 'bK', g14: 'yK', n8: 'gK' };
    expect(playAll(gameWith({ ...kings, d2: 'rR' }), ['d2d8']).players.red.points).toBe(5);
    expect(playAll(gameWith({ ...kings, d2: 'rQ' }), ['d2d8']).players.red.points).toBe(1);
  });

  it('gives 20 to a player stalemated on their turn, who is then out', () => {
    const game = gameWith({ h1: 'rK', b11: 'rR', n5: 'rR', a4: 'bK', g14: 'yK', n8: 'gK' });
    const after = playAll(game, ['h1h2']);
    expect(after.players.blue).toEqual({ status: 'out', reason: 'stalemated', points: 20 });
    expect(after.turn).toBe('yellow');
  });

  it('lets the next player take a king left in check for 20', () => {
    const game = gameWith({ h1: 'rK', d10: 'rB', a10: 'bR', a5: 'bK', h10: 'yK', n8: 'gK' });
    const checked = playAll(game, ['d10e11']);
    expect(isInCheck(checked, 'yellow')).toBe(true);
    expect(checked.players.yellow.status).toBe('active');
    const taken = playAll(checked, ['a10h10']);
    expect(taken.players.blue.points).toBe(20);
    expect(taken.players.yellow).toMatchObject({ status: 'out', reason: 'king-captured' });
    expect(taken.turn).toBe('green');
  });

  it('turns a resigned army grey but keeps its king walking at random', () => {
    const game = gameWith({ ...KINGS, d4: 'rR', e5: 'bQ' }, { turn: 'blue' });
    const resigned = resign(game, 'red', 'resigned', never);
    expect(resigned.players.red).toEqual({ status: 'zombie', reason: 'resigned', points: 0 });
    expect(movesOf(resigned, 'red').every((m) => m.startsWith('h1'))).toBe(true);
    // Taking the grey rook scores nothing; then Red's king walks by itself before Yellow plays.
    const after = playAll(resigned, ['e5d4', 'g14g13', 'n8n9']);
    expect(after.players.blue.points).toBe(0);
    expect(after.lastMove?.army).toBe('red');
    expect(after.turn).toBe('blue');
  });

  it('a resign on your own turn passes the move after the king walks', () => {
    const resigned = resign(gameWith({ ...KINGS, e5: 'bR' }), 'red', 'timeout', () => 0);
    expect(resigned.lastMove?.army).toBe('red');
    expect(resigned.turn).toBe('blue');
  });

  it('shares 10 points among the living when a walking king is stalemated', () => {
    const game = gameWith({ h1: 'rK', b11: 'rR', n5: 'rR', a4: 'bK', g14: 'yK', n8: 'gK' }, { status: { blue: 'zombie' } });
    const after = playAll(game, ['h1h2']);
    expect(after.players.blue.status).toBe('out');
    expect([after.players.red.points, after.players.yellow.points, after.players.green.points]).toEqual([10, 10, 10]);
  });

  it('ends when one player is left, who gets 20 for every walking king, and ranks by points', () => {
    let game = gameWith({ ...KINGS, e5: 'rQ', e9: 'yQ' });
    game = playAll(game, ['e5e9']);
    expect(game.players.red.points).toBe(9);
    game = resign(game, 'blue', 'resigned', () => 0);
    game = resign(game, 'yellow', 'abandoned', () => 0);
    expect(game.outcome).toBeNull();
    game = resign(game, 'red', 'timeout', () => 0);
    expect(game.players.green.points).toBe(60);
    expect(game.outcome).toEqual({ winners: ['green'], reason: 'timeout', draw: false, loser: 'red' });
  });

  it('lets a leader with two players left claim the win only when nobody can catch them', () => {
    const out = { status: { blue: 'out' as const, yellow: 'out' as const } };
    expect(canClaim(gameWith(KINGS, { ...out, points: { red: 41, green: 20 } }), 'red')).toBe(true);
    expect(canClaim(gameWith(KINGS, { ...out, points: { red: 40, green: 20 } }), 'red')).toBe(false);
    expect(canClaim(gameWith(KINGS, { ...out, points: { red: 41, green: 20, blue: 45 } }), 'red')).toBe(false);
    const walking = { status: { blue: 'out' as const, yellow: 'zombie' as const } };
    expect(canClaim(gameWith(KINGS, { ...walking, points: { red: 41, green: 0 } }), 'red')).toBe(true);
    expect(canClaim(gameWith(KINGS, { ...walking, points: { red: 41, green: 20 } }), 'red')).toBe(false);
    const claimed = claim(gameWith(KINGS, { ...out, points: { red: 41, green: 20 } }), 'red', never);
    expect(claimed.players.green.points).toBe(40);
    expect(claimed.outcome).toEqual({ winners: ['red'], reason: 'claim', draw: false, loser: null });
  });

  it('draws on insufficient material with 10 points to everyone still playing', () => {
    const after = playAll(gameWith({ ...KINGS, e5: 'rN' }), ['h1h2']);
    expect(after.outcome).toEqual({ winners: ['red', 'blue', 'yellow', 'green'], reason: 'insufficient', draw: true, loser: null });
    expect(after.players.red.points).toBe(10);
  });

  it('draws by threefold repetition and by the fifty-move rule', () => {
    const shuffle = ['h1h2', 'a7a6', 'g14g13', 'n8n9', 'h2h1', 'a6a7', 'g13g14', 'n9n8'];
    const pieces = { ...KINGS, e5: 'rR', j10: 'yR' };
    const twice = playAll(gameWith(pieces), [...shuffle, ...shuffle]);
    expect(twice.outcome).toBeNull();
    const thrice = playAll(twice, ['h1h2']);
    expect(thrice.outcome?.reason).toBe('threefold');
    const tired = { ...gameWith(pieces), quiet: 199 };
    expect(playAll(tired, ['h1h2']).outcome?.reason).toBe('fifty-move');
  });
});

describe('teams', () => {
  const mating = { d1: 'rK', d2: 'rP', e2: 'rP', k5: 'bR', a7: 'bK', f5: 'yR', g14: 'yK', n8: 'gK' };

  it('checkmates only when the mated player is to move, so a partner can still block', () => {
    const blocked = playAll(gameWith(mating, { variant: 'teams', turn: 'blue' }), ['k5k1', 'f5f1', 'n8n9']);
    expect(blocked.outcome).toBeNull();
    expect(blocked.turn).toBe('red');
    const mated = playAll(gameWith(mating, { variant: 'teams', turn: 'blue' }), ['k5k1', 'g14g13', 'n8n9']);
    expect(mated.outcome).toEqual({ winners: ['blue', 'green'], reason: 'checkmate', draw: false, loser: 'red' });
  });

  it('mates at once in free-for-all for the same move', () => {
    const after = playAll(gameWith(mating, { turn: 'blue' }), ['k5k1']);
    expect(after.players.red.reason).toBe('checkmated');
    expect(after.players.blue.points).toBe(20);
  });

  it('draws on stalemate', () => {
    const game = gameWith({ d1: 'rK', e10: 'bR', k2: 'gR', a7: 'bK', g14: 'yK', n8: 'gK' }, { variant: 'teams', turn: 'green' });
    expect(playAll(game, ['n8n9']).outcome).toEqual({ winners: [], reason: 'stalemate', draw: true, loser: 'red' });
  });

  it('loses for the whole team on resign or flag, and keeps no points', () => {
    const game = playAll(newGame('teams'), ['h2h3', 'b7c7']);
    expect(resign(game, 'yellow', 'timeout', never).outcome).toEqual({
      winners: ['blue', 'green'],
      reason: 'timeout',
      draw: false,
      loser: 'yellow',
    });
    expect(game.players.red.points).toBe(0);
  });
});
