import type { FourPlayerConfig } from '@chessdc/shared';
import { describe, expect, it } from 'vitest';
import { type Actor, CommandRejected, type ModeContext } from '../../sessions/types';
import { type FourPlayerState, fourPlayerMode as mode } from './mode';

const ctx: ModeContext = { now: 1_000, random: () => 0 };
const ffa: FourPlayerConfig = { variant: 'ffa', timeControl: { initialMs: 60_000, incrementMs: 5_000 } };
const teams: FourPlayerConfig = { variant: 'teams', timeControl: null };
const ALL = ['red', 'blue', 'yellow', 'green'];
const seat = (army: string): Actor => ({ userId: army, seatIds: [army] });

function playMoves(state: FourPlayerState, ucis: string[]): FourPlayerState {
  let s = state;
  for (const uci of ucis) s = mode.apply(s, seat(s.turn), { type: 'move', uci, ply: s.ply }, ctx).state;
  return s;
}

function rejection(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof CommandRejected) return error.reason;
  }
  return 'accepted';
}

describe('fourplayer mode', () => {
  it('offers four army seats on per-army clocks, teamed up across the board in Teams', () => {
    expect(mode.seats(ffa).map((s) => [s.id, s.team, s.clock])).toEqual(ALL.map((a) => [a, a, a]));
    expect(mode.seats(teams).map((s) => s.team)).toEqual(['red-yellow', 'blue-green', 'red-yellow', 'blue-green']);
    expect([mode.minOccupied(ffa), mode.minOccupied(teams)]).toEqual([3, 4]);
    expect(mode.clocks(ffa)).toEqual(Object.fromEntries(ALL.map((a) => [a, ffa.timeControl])));
    expect(mode.clocks(teams)).toBeNull();
  });

  it('freezes an empty seat and skips it', () => {
    const state = mode.init(ffa, ['red', 'yellow', 'green'], ctx);
    const view = mode.view(state, seat('blue'));
    expect(view.players.blue).toMatchObject({ status: 'out', reason: 'empty' });
    expect(view.pieces.filter((p) => p.army === 'blue').every((p) => !p.live)).toBe(true);
    const after = playMoves(state, ['h2h3']);
    expect(mode.runningClocks(after)).toEqual(['yellow']);
  });

  it('rejects stale, out-of-turn and illegal moves with their reasons', () => {
    const state = mode.init(ffa, ALL, ctx);
    expect(rejection(() => mode.apply(state, seat('red'), { type: 'move', uci: 'h2h3', ply: 1 }, ctx))).toBe('stale');
    expect(rejection(() => mode.apply(state, seat('blue'), { type: 'move', uci: 'b7c7', ply: 0 }, ctx))).toBe('not_your_turn');
    expect(rejection(() => mode.apply(state, seat('red'), { type: 'move', uci: 'h2h5', ply: 0 }, ctx))).toBe('illegal');
    expect(rejection(() => mode.apply(state, { userId: 'x', seatIds: [] }, { type: 'resign' }, ctx))).toBe('not_your_turn');
    expect(rejection(() => mode.apply(state, seat('red'), { type: 'claim' }, ctx))).toBe('conflict');
  });

  it('shows legal moves only to the player to move and survives a JSON round trip', () => {
    const stored: FourPlayerState = JSON.parse(JSON.stringify(playMoves(mode.init(ffa, ALL, ctx), ['h2h4'])));
    expect(mode.view(stored, seat('blue')).legalMoves).toHaveLength(20);
    expect(mode.view(stored, seat('red')).legalMoves).toEqual([]);
    expect(mode.view(stored, null).you).toBeNull();
    const next = playMoves(stored, ['b7c7']);
    expect(mode.view(next, null).lastMove).toEqual({ army: 'blue', from: 'b7', to: 'c7' });
  });

  it('turns a flagged FFA player grey and plays on; the last one standing ends it', () => {
    let state = playMoves(mode.init(ffa, ALL, ctx), ['h2h3', 'b7c7', 'g13g12', 'm8l8']);
    state = mode.onFlag(state, 'red', ctx).state;
    expect(state.players.red.status).toBe('zombie');
    expect(state.lastMove).toMatchObject({ army: 'red' });
    expect(mode.result(state)).toBeNull();
    expect(mode.runningClocks(state)).toEqual(['blue']);
    state = mode.apply(state, seat('blue'), { type: 'resign' }, ctx).state;
    expect(rejection(() => mode.apply(state, seat('blue'), { type: 'resign' }, ctx))).toBe('conflict');
    state = mode.onAbandon(state, 'yellow', ctx).state;
    expect(mode.result(state)).toEqual({ kind: 'win', winners: ['green'], reason: 'abandoned' });
    expect(mode.runningClocks(state)).toEqual([]);
  });

  it('loses for the whole team on a flag in Teams', () => {
    const state = mode.onFlag(mode.init(teams, ALL, ctx), 'green', ctx).state;
    expect(mode.result(state)).toEqual({ kind: 'win', winners: ['red-yellow'], reason: 'timeout' });
  });
});
