import { fourPlayer as fp } from '@rok/rules';
import type { FourArmy, FourPlayerConfig, PublicUser, ReplayOf } from '@rok/shared';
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

  it('starts a 1v1v1 with the empty seat’s corner open and skips it', () => {
    const state = mode.init(ffa, ['red', 'yellow', 'green'], ctx);
    const view = mode.view(state, seat('blue'));
    expect(view.players.blue).toMatchObject({ status: 'out', reason: 'empty' });
    expect(view.pieces.filter((p) => p.army === 'blue')).toEqual([]);
    expect(view.pieces).toHaveLength(48);
    const after = playMoves(state, ['h2h3']);
    expect(mode.runningClocks(after)).toEqual(['yellow']);
    expect(mode.runningClocks(playMoves(after, ['g13g12', 'm8l8']))).toEqual(['red']);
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

  it('loses for the whole team on a flag in Teams, and every viewer sees whose flag ended it', () => {
    const state = mode.onFlag(mode.init(teams, ALL, ctx), 'green', ctx).state;
    expect(mode.result(state)).toEqual({ kind: 'win', winners: ['red-yellow'], reason: 'timeout' });
    expect(mode.view(state, null).outcome).toEqual({ winners: ['red', 'yellow'], reason: 'timeout', draw: false, loser: 'green' });
  });

  it('ends Teams on the first mate and names the mated army for players and spectators', () => {
    const state = playMoves(teamsPosition(MATING, 'blue'), ['k5k1', 'g14g13', 'n8n9']);
    expect(mode.result(state)).toEqual({ kind: 'win', winners: ['blue-green'], reason: 'checkmate' });
    for (const viewer of [seat('red'), seat('blue'), null]) {
      const view = mode.view(state, viewer);
      expect(view.outcome).toMatchObject({ reason: 'checkmate', loser: 'red' });
      expect(view.players.red.inCheck).toBe(true);
      expect(view.turn).toBeNull();
      expect(view.legalMoves).toEqual([]);
    }
  });

  it('keeps the whole timeline for the replay: moves, walking kings, flags, points and the end', () => {
    const random = seeded(3);
    const at = (now: number): ModeContext => ({ now, random });
    let state = mode.init(ffa, ['red', 'blue', 'yellow'], at(1_000));
    state = mode.apply(state, seat('red'), { type: 'move', uci: 'h2h3', ply: 0 }, at(3_000)).state;
    state = mode.apply(state, seat('blue'), { type: 'move', uci: 'b8c8', ply: 1 }, at(4_000)).state;
    state = mode.apply(state, seat('yellow'), { type: 'move', uci: 'g13g12', ply: 2 }, at(6_000)).state;
    // A restart stops time: the 10 s the server was down never show up in the timeline.
    state = mode.onResume!(state, 10_000);
    state = mode.apply(state, seat('blue'), { type: 'resign' }, at(17_000)).state;
    state = mode.apply(state, seat('red'), { type: 'move', uci: 'i2i3', ply: 3 }, at(18_000)).state;
    state = mode.onFlag(state, 'yellow', at(80_000)).state;
    const result = mode.result(state)!;
    expect(result).toMatchObject({ kind: 'win', winners: ['red'], reason: 'timeout' });

    const seats = ALL.map((army) => ({ seatId: army, user: army === 'green' ? null : user(army), ready: true }));
    const [record] = mode.records!(JSON.parse(JSON.stringify(state)), {
      sessionId: 's1',
      config: ffa,
      seats,
      result,
      guildId: null,
      startedAt: 1_000,
      endedAt: 80_000,
    });
    expect(record!.meta?.seats?.map((s) => s.seat)).toEqual(['red', 'blue', 'yellow']);
    expect(record!.meta).toMatchObject({ winners: ['red'], reason: 'timeout' });
    expect(record!.white).toEqual({ kind: 'user', user: user('red') });
    const replay = record!.replay as ReplayOf<'fourplayer'>;
    expect(replay.start).toEqual({ variant: 'ffa', empty: ['green'], timeControl: ffa.timeControl });
    expect(replay.moves.map((m) => [m.by, m.move.action.type, m.at])).toEqual([
      ['red', 'move', 2_000],
      ['blue', 'move', 3_000],
      ['yellow', 'move', 5_000],
      ['blue', 'resign', 6_000],
      ['red', 'move', 7_000],
      ['yellow', 'resign', 69_000],
    ]);
    const positions = fp.replayGame(
      replay.start.variant,
      replay.start.empty,
      replay.moves.map((m) => ({ army: m.by as FourArmy, ...m.move })),
    );
    const { steps: _steps, pausedMs: _paused, ...finalGame } = state;
    expect(positions.at(-1)).toEqual(finalGame);
    expect(positions.at(-1)!.players.red.points).toBe(40);
  });

  it('stores no replay for a game started before replays existed', () => {
    const { steps: _steps, ...old } = playMoves(mode.init(teams, ALL, ctx), ['h2h3']);
    const state = mode.onFlag(old, 'blue', ctx).state;
    expect(state.steps).toBeUndefined();
    const [record] = mode.records!(state, {
      sessionId: 's1',
      config: teams,
      seats: ALL.map((army) => ({ seatId: army, user: user(army), ready: true })),
      result: mode.result(state)!,
      guildId: null,
      startedAt: 0,
      endedAt: 1,
    });
    expect(record).toMatchObject({ result: '1-0', termination: 'timeout', replay: null });
    expect(record!.white).toMatchObject({ kind: 'team', name: 'Red + Yellow' });
  });
});

const MATING = { d1: 'rK', d2: 'rP', e2: 'rP', k5: 'bR', a7: 'bK', f5: 'yR', g14: 'yK', n8: 'gK' };

/** A Teams game with only these pieces (`{ d1: 'rK' }`: army letter, piece letter), `turn` to move. */
function teamsPosition(pieces: Record<string, string>, turn: FourArmy): FourPlayerState {
  const armies: Record<string, FourArmy> = { r: 'red', b: 'blue', y: 'yellow', g: 'green' };
  const state = mode.init(teams, ALL, ctx);
  const board: FourPlayerState['board'] = state.board.map(() => null);
  for (const [square, code] of Object.entries(pieces))
    board[fp.parseSquare(square)!] = { army: armies[code[0]!]!, type: code[1]!.toLowerCase() as fp.PieceType };
  const castling = { red: [], blue: [], yellow: [], green: [] };
  return { ...state, board, turn, castling, positions: [] };
}

function user(id: string): PublicUser {
  return { id, name: id, avatarUrl: '' };
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
