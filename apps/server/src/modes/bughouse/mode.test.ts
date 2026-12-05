import type { BughouseBoardId, BughouseReplay, BughouseView } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import type { Actor, ModeContext } from '../../sessions/types';
import { type BughouseState, bughouseMode as mode } from './mode';

const ctx: ModeContext = { now: 1_000, random: () => 0 };
const aw: Actor = { userId: '1', seatIds: ['a-white'] };
const ab: Actor = { userId: '2', seatIds: ['a-black'] };
const bw: Actor = { userId: '3', seatIds: ['b-white'] };
const bb: Actor = { userId: '4', seatIds: ['b-black'] };
const config = { timeControl: { initialMs: 180_000, incrementMs: 0 } };

function fresh(fens: Partial<Record<BughouseBoardId, string>> = {}): BughouseState {
  const state = mode.init(config, ['a-white', 'a-black', 'b-white', 'b-black'], ctx);
  return {
    ...state,
    boards: {
      a: fens.a ? { fen: fens.a, moves: [] } : state.boards.a,
      b: fens.b ? { fen: fens.b, moves: [] } : state.boards.b,
    },
  };
}

function move(state: BughouseState, actor: Actor, board: BughouseBoardId, notation: string): BughouseState {
  return mode.apply(state, actor, { type: 'move', board, move: notation, ply: state.boards[board].moves.length }, ctx).state;
}

const tryMove = (state: BughouseState, actor: Actor, board: BughouseBoardId, notation: string) => () => move(state, actor, board, notation);

const view = (state: BughouseState, actor: Actor | null): BughouseView => mode.view(state, actor);

const empty = { p: 0, n: 0, b: 0, r: 0, q: 0 };

describe('bughouse pockets', () => {
  it('sends captured pieces to the partner, in the partner color', () => {
    let s = move(fresh(), aw, 'a', 'e2e4');
    s = move(s, ab, 'a', 'd7d5');
    s = move(s, aw, 'a', 'e4d5');
    // White on board A took a pawn: it lands with black on board B, never with white on A.
    const v = view(s, bb);
    expect(v.boards.a.pockets).toEqual({ white: empty, black: empty });
    expect(v.boards.b.pockets).toEqual({ white: empty, black: { ...empty, p: 1 } });

    s = move(s, bw, 'b', 'e2e4');
    expect(view(s, bb).legal.b.drops.p).toContain('d5');
    expect(view(s, bb).legal.b.drops.p).not.toContain('d1');
    s = move(s, bb, 'b', 'P@d5');
    expect(view(s, null).boards.b.pockets.black).toEqual(empty);
    expect(view(s, null).boards.b.moves.at(-1)).toEqual({ uci: 'P@d5', san: 'P@d5' });

    // White on board B takes it back: board A black (white's partner) gets a pawn.
    s = move(s, bw, 'b', 'e4d5');
    expect(view(s, null).boards.a.pockets.black).toEqual({ ...empty, p: 1 });
    expect(view(s, null).boards.b.lastMove).toEqual({ from: 'e4', to: 'd5' });
  });

  it('turns a captured promoted piece back into a pawn', () => {
    let s = fresh({ a: '4k3/1P6/2n5/8/8/8/8/4K3[] w - - 0 1' });
    s = move(s, aw, 'a', 'b7b8q');
    expect(view(s, null).boards.a.promoted).toEqual(['b8']);
    expect(view(s, null).boards.a.check).toBe(true);
    s = move(s, ab, 'a', 'c6b8');
    expect(view(s, null).boards.a.promoted).toEqual([]);
    expect(view(s, null).boards.b.pockets.white).toEqual({ ...empty, p: 1 });
  });

  it('lets a pawn dropped on the second rank make a double step', () => {
    let s = fresh({ a: '4k3/8/8/8/8/8/8/4K3[P] w - - 0 1' });
    s = move(s, aw, 'a', 'P@d2');
    s = move(s, ab, 'a', 'e8e7');
    expect(view(s, aw).legal.a.moves).toContain('d2d4');
  });
});

describe('bughouse drops', () => {
  it('refuses pawns on the back ranks, occupied squares and pieces you do not have', () => {
    const s = fresh({ a: '4k3/8/8/8/8/8/8/4K3[PN] w - - 0 1' });
    expect(tryMove(s, aw, 'a', 'P@d8')).toThrow("You can't drop that piece there");
    expect(tryMove(s, aw, 'a', 'P@d1')).toThrow("You can't drop that piece there");
    expect(tryMove(s, aw, 'a', 'N@e1')).toThrow("You can't drop that piece there");
    expect(tryMove(s, aw, 'a', 'Q@d4')).toThrow("You can't drop that piece there");
    expect(view(s, aw).legal.a.drops.n).toContain('d1');
    expect(view(s, aw).legal.a.drops.p).not.toContain('d8');
    expect(view(s, aw).legal.a.drops.q).toEqual([]);
    expect(view(move(s, aw, 'a', 'N@d1'), null).boards.a.pockets.white).toEqual({ ...empty, p: 1 });
  });

  it('only allows drops that block a check', () => {
    const s = fresh({ a: '4r2k/8/8/8/8/8/8/4K3[N] w - - 0 1' });
    expect(tryMove(s, aw, 'a', 'N@a3')).toThrow("You can't drop that piece there");
    expect(view(s, aw).legal.a.drops.n.sort()).toEqual(['e2', 'e3', 'e4', 'e5', 'e6', 'e7']);
    expect(view(move(s, aw, 'a', 'N@e4'), null).boards.a.check).toBe(false);
  });
});

describe('bughouse mate', () => {
  it('does not call it mate when a drop could block the check, even with an empty pocket', () => {
    const s = move(fresh({ a: 'r3k3/8/8/8/8/8/6PP/7K[] b - - 0 1' }), ab, 'a', 'a8a1');
    const v = view(s, aw);
    expect(mode.result(s)).toBeNull();
    expect(v.boards.a.waiting).toBe(true);
    expect(v.boards.a.moves.at(-1)?.san).toBe('Ra1+');
    expect(v.legal.a.moves).toEqual([]);
    expect(mode.runningClocks(s)).toEqual(['a-white', 'b-white']);
  });

  it('saves the waiting player once the partner sends a piece', () => {
    let s = move(fresh({ a: 'r3k3/8/8/8/8/8/6PP/7K[] b - - 0 1', b: '4k3/3Q4/8/8/8/8/8/4K3[] b - - 0 1' }), ab, 'a', 'a8a1');
    s = move(s, bb, 'b', 'e8d7');
    expect(view(s, aw).legal.a.drops.q.sort()).toEqual(['b1', 'c1', 'd1', 'e1', 'f1', 'g1']);
    s = move(s, aw, 'a', 'Q@g1');
    expect(view(s, null).boards.a.check).toBe(false);
  });

  it('treats a stalemate as waiting, not a draw', () => {
    const s = move(fresh({ a: 'k7/8/8/8/8/8/1Q6/7K[] w - - 0 1' }), aw, 'a', 'b2b6');
    expect(mode.result(s)).toBeNull();
    expect(view(s, ab).boards.a.waiting).toBe(true);
    expect(view(s, ab).legal.a.moves).toEqual([]);
  });

  it('ends the whole match on a mate no drop can stop', () => {
    let s = fresh({ a: '4k3/8/8/8/4n3/8/6PP/6RK[] b - - 0 1' });
    s = move(s, bw, 'b', 'e2e4');
    s = move(s, ab, 'a', 'e4f2');
    expect(view(s, null).boards.a.moves.at(-1)?.san).toBe('Nf2#');
    expect(mode.result(s)).toEqual({ kind: 'win', winners: ['team2'], reason: 'checkmate' });
    expect(view(s, null).outcome).toEqual({ winner: 'team2', board: 'a', reason: 'checkmate' });
    expect(mode.runningClocks(s)).toEqual([]);
    expect(tryMove(s, bb, 'b', 'e7e5')).toThrow('The game is over');
    expect(view(s, bb).legal.b.moves).toEqual([]);
  });

  it('mates with a drop too', () => {
    const s = move(fresh({ a: '6rk/6pp/8/8/8/8/8/4K3[N] w - - 0 1' }), aw, 'a', 'N@f7');
    expect(mode.result(s)).toEqual({ kind: 'win', winners: ['team1'], reason: 'checkmate' });
  });
});

describe('bughouse clocks and endings', () => {
  it('runs the side-to-move clock on both boards at once', () => {
    let s = fresh();
    expect(mode.runningClocks(s)).toEqual(['a-white', 'b-white']);
    expect(mode.apply(s, aw, { type: 'move', board: 'a', move: 'e2e4', ply: 0 }, ctx).turnEndedFor).toEqual(['a-white']);
    s = move(s, aw, 'a', 'e2e4');
    expect(mode.runningClocks(s)).toEqual(['a-black', 'b-white']);
    s = move(s, bw, 'b', 'd2d4');
    expect(mode.runningClocks(s)).toEqual(['a-black', 'b-black']);
  });

  it('draws when both teams run out at the same instant, and calls it no game if nobody moved', () => {
    expect(mode.result(mode.onSimultaneousFlags!(fresh(), ['a-white', 'b-white'], ctx).state)).toEqual({
      kind: 'aborted',
      winners: [],
      reason: 'aborted',
    });
    const s = move(fresh(), aw, 'a', 'e2e4');
    expect(mode.result(mode.onSimultaneousFlags!(s, ['a-black', 'b-black'], ctx).state)).toEqual({
      kind: 'draw',
      winners: [],
      reason: 'timeout',
    });
    // One team's two clocks at once is still that team's loss.
    expect(mode.result(mode.onSimultaneousFlags!(s, ['a-black', 'b-white'], ctx).state)).toMatchObject({ winners: ['team1'] });
  });

  it('gives the match to the other team when a clock runs out', () => {
    const s = move(fresh(), aw, 'a', 'e2e4');
    expect(mode.result(mode.onFlag(s, 'b-white', ctx).state)).toEqual({ kind: 'win', winners: ['team1'], reason: 'timeout' });
    expect(view(mode.onFlag(s, 'a-white', ctx).state, null).outcome).toEqual({ winner: 'team2', board: 'a', reason: 'timeout' });
  });

  it('lets either partner resign for the team', () => {
    const s = mode.apply(fresh(), bb, { type: 'resign' }, ctx).state;
    expect(mode.result(s)).toEqual({ kind: 'win', winners: ['team2'], reason: 'resign' });
    expect(view(s, null).outcome?.board).toBe('b');
  });

  it('aborts when someone leaves before any move and forfeits after', () => {
    expect(mode.result(mode.onAbandon(fresh(), 'a-black', ctx).state)).toEqual({ kind: 'aborted', winners: [], reason: 'aborted' });
    const started = move(fresh(), aw, 'a', 'e2e4');
    expect(mode.result(mode.onAbandon(started, 'b-black', ctx).state)).toEqual({ kind: 'win', winners: ['team2'], reason: 'abandoned' });
  });
});

describe('bughouse commands', () => {
  it('rejects moves out of turn, on the wrong board, and with a stale ply', () => {
    const s = fresh();
    expect(tryMove(s, ab, 'a', 'e7e5')).toThrow("It's not your turn");
    expect(tryMove(s, bw, 'a', 'e2e4')).toThrow("You're not playing on that board");
    expect(() => mode.apply(s, aw, { type: 'move', board: 'a', move: 'e2e4', ply: 3 }, ctx)).toThrow('The position changed');
    expect(tryMove(s, aw, 'a', 'e2e5')).toThrow("That move isn't allowed");
    expect(() => mode.apply(s, { userId: '9', seatIds: [] }, { type: 'resign' }, ctx)).toThrow("You're not playing");
  });

  it('shows legal moves only to the player to move, on their own board', () => {
    const s = fresh();
    expect(view(s, aw).legal.a.moves).toHaveLength(20);
    expect(view(s, aw).legal.b.moves).toEqual([]);
    expect(view(s, aw).you).toEqual({ seat: 'a-white', board: 'a', color: 'white', team: 'team1', seats: ['a-white'] });
    expect(view(s, ab).legal.a.moves).toEqual([]);
    expect(view(s, null).you).toBeNull();
    expect(view(s, null).boards.a.fen).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  });

  it('offers castling as the king two-square step and plays it', () => {
    const s = fresh({ a: 'r3k2r/8/8/8/8/8/8/R3K2R[] w KQkq - 0 1' });
    expect(view(s, aw).legal.a.moves).toEqual(expect.arrayContaining(['e1g1', 'e1c1']));
    expect(view(move(s, aw, 'a', 'e1g1'), null).boards.a.fen).toBe('r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1');
  });

  it('shares quick-chat hints with the team only', () => {
    let s = mode.apply(fresh(), aw, { type: 'hint', hint: 'need-n' }, { now: 5, random: () => 0 }).state;
    s = mode.apply(s, ab, { type: 'hint', hint: 'hurry' }, ctx).state;
    expect(view(s, bb).hints).toEqual([{ id: 1, seat: 'a-white', hint: 'need-n', at: 5 }]);
    expect(view(s, bw).hints).toEqual([{ id: 2, seat: 'a-black', hint: 'hurry', at: 1_000 }]);
    expect(view(s, null).hints).toEqual([]);
  });

  it('keeps working on a state loaded back from JSON', () => {
    const stored: BughouseState = JSON.parse(JSON.stringify(move(move(fresh(), aw, 'a', 'e2e4'), ab, 'a', 'd7d5')));
    expect(view(move(stored, aw, 'a', 'e4d5'), null).boards.b.pockets.black.p).toBe(1);
  });

  it('keeps partners together and swaps boards on a rematch', () => {
    expect(mode.rematchSeats?.(config, ['1', '2', '3', '4'])).toEqual(['4', '3', '2', '1']);
  });
});

describe('bughouse 2v1', () => {
  const solo: Actor = { userId: '1', seatIds: ['a-white', 'b-black'] };
  const user = (id: string) => ({ id, name: `p${id}`, avatarUrl: '' });

  it('gives the player alone on a team its empty seat too', () => {
    const seated = [
      { seatId: 'a-white', user: user('1'), ready: true },
      { seatId: 'a-black', user: user('2'), ready: true },
      { seatId: 'b-white', user: user('3'), ready: true },
      { seatId: 'b-black', user: null, ready: false },
    ];
    expect(mode.minOccupied(config)).toBe(3);
    expect(mode.fillSeats?.(config, seated).map((s) => s.user?.id ?? null)).toEqual(['1', '2', '3', '1']);
    // A full table stays as it is.
    const full = seated.map((s) => (s.user ? s : { ...s, user: user('4') }));
    expect(mode.fillSeats?.(config, full)).toEqual(full);
  });

  it('lets the solo player move on both boards and keeps their captures for their other board', () => {
    let s = fresh();
    expect(view(s, solo).you).toMatchObject({ seat: 'a-white', board: 'a', seats: ['a-white', 'b-black'] });
    expect(view(s, solo).legal.a.moves).toHaveLength(20);
    // Board B: white moves first, so the solo player (black there) waits.
    expect(view(s, solo).legal.b.moves).toEqual([]);
    s = move(s, solo, 'a', 'e2e4');
    s = move(s, bw, 'b', 'd2d4');
    expect(view(s, solo).legal.b.moves).toHaveLength(20);
    s = move(s, solo, 'b', 'e7e5');
    s = move(s, ab, 'a', 'd7d5');
    s = move(s, solo, 'a', 'e4d5');
    // The pawn taken on board A lands in the solo player's own pocket on board B.
    expect(view(s, solo).boards.b.pockets.black).toEqual({ ...empty, p: 1 });
    s = move(s, bw, 'b', 'd4e5');
    expect(view(s, solo).legal.b.drops.p).toContain('d5');
    s = move(s, solo, 'b', 'P@d5');
    expect(view(s, null).boards.b.moves.at(-1)?.uci).toBe('P@d5');
    // The opponents never get to move for them.
    expect(tryMove(s, ab, 'b', 'e5e6')).toThrow("You're not playing on that board");
  });

  it('ends the match for the whole team on a mate on either board', () => {
    const s = move(fresh({ b: 'k7/8/8/8/8/8/6PP/6RK[n] b - - 0 1' }), solo, 'b', 'N@f2');
    expect(mode.result(s)).toEqual({ kind: 'win', winners: ['team1'], reason: 'checkmate' });
    expect(view(s, null).outcome).toEqual({ winner: 'team1', board: 'b', reason: 'checkmate' });
    expect(view(s, solo).legal.a.moves).toEqual([]);
  });
});

describe('bughouse replays', () => {
  it('stores both boards in order, with pockets after every move', () => {
    let s = mode.init(config, ['a-white', 'a-black', 'b-white', 'b-black'], { now: 10_000, random: () => 0 });
    const at = (now: number) => ({ now, random: () => 0 });
    const play = (actor: Actor, board: BughouseBoardId, notation: string, now: number) => {
      s = mode.apply(s, actor, { type: 'move', board, move: notation, ply: s.boards[board].moves.length }, at(now)).state;
    };
    play(aw, 'a', 'e2e4', 11_000);
    play(bw, 'b', 'd2d4', 11_500);
    play(ab, 'a', 'd7d5', 12_000);
    play(aw, 'a', 'e4d5', 13_000);
    play(bb, 'b', 'P@d5', 14_000);
    play(ab, 'a', 'd8d5', 15_000);
    s = mode.apply(s, ab, { type: 'resign' }, at(16_000)).state;
    const seats = (['a-white', 'a-black', 'b-white', 'b-black'] as const).map((seatId, i) => ({
      seatId,
      user: { id: String(i + 1), name: `p${i + 1}`, avatarUrl: '' },
      ready: true,
    }));
    const result = mode.result(s)!;
    const [record] = mode.records!(s, { sessionId: 's1', config, seats, result, guildId: null, startedAt: 10_000, endedAt: 16_000 });
    expect(record).toMatchObject({
      mode: 'bughouse',
      result: '1-0',
      termination: 'resign',
      white: { kind: 'team', name: 'p1 & p4' },
      black: { kind: 'team', name: 'p2 & p3' },
      meta: { winners: ['team1'] },
    });
    expect(record?.meta?.seats).toHaveLength(4);
    const replay = record?.replay as BughouseReplay;
    expect(replay.start.fen).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(replay.moves.map((m) => [m.by, m.move.board, m.move.uci, m.at])).toEqual([
      ['a-white', 'a', 'e2e4', 1_000],
      ['b-white', 'b', 'd2d4', 1_500],
      ['a-black', 'a', 'd7d5', 2_000],
      ['a-white', 'a', 'e4d5', 3_000],
      ['b-black', 'b', 'P@d5', 4_000],
      ['a-black', 'a', 'd8d5', 5_000],
    ]);
    // The capture on board A filled board B's pocket; the drop emptied it again.
    expect(replay.moves[3]?.move.pockets).toEqual({ a: '', b: 'p' });
    expect(replay.moves[4]?.move).toMatchObject({ san: 'P@d5', pockets: { a: '', b: '' } });
    expect(replay.moves[4]?.move.fen).toBe('rnbqkbnr/pppppppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2');
    // Black's recapture on board A goes to white on board B.
    expect(replay.moves[5]?.move.pockets).toEqual({ a: '', b: 'P' });
  });
});
