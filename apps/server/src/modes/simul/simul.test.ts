import type { SessionView, SimulCommand, SimulConfig, SimulView } from '@rok/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gameParticipants, games } from '../../modules/games/schema';
import { gameSessions } from '../../sessions/schema';
import type { SessionFinishedEvent } from '../../sessions/service';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from '../../sessions/testing';
import type { Actor, ModeContext } from '../../sessions/types';
import { type SimulState, simulMode } from './mode';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

const untimed: SimulConfig = { timeControl: null, colors: 'white' };
const timed = (initialMs: number, incrementMs = 0): SimulConfig => ({ timeControl: { initialMs, incrementMs }, colors: 'white' });

function game(view: SessionView): SimulView {
  if (view.mode !== 'simul' || !view.game) throw new Error('No simul in this view');
  return view.game;
}

const current = (id: string) => t.services.sessions.view(id, null);
const boardOf = (id: string, seat: string) => game(current(id)).boards.find((b) => b.seat === seat)!;

function send(player: Player, id: string, command: SimulCommand) {
  return player.api.sessions.command({ id, rev: current(id).rev, command });
}

const move = (player: Player, id: string, board: string, uci: string) =>
  send(player, id, { type: 'move', board, uci, ply: boardOf(id, board).moves.length });

/** Host Ann with `friends` friends at boards b1.. in seat order, started and watching. */
async function startSimul(config: SimulConfig = untimed, friends = 3) {
  const host = t.signIn('1', 'ann');
  const others = Array.from({ length: friends }, (_, i) => t.signIn(String(i + 2), `friend${i + 1}`));
  for (const p of [host, ...others]) await p.join();
  const { id } = await host.api.sessions.create({ room: ROOM, setup: { mode: 'simul', config } });
  for (const [i, p] of others.entries()) {
    await p.api.sessions.sit({ id, seatId: `b${i + 1}` });
    await p.api.sessions.ready({ id, ready: true });
  }
  await host.api.sessions.start({ id });
  for (const p of [host, ...others]) await p.watch(id);
  return { host, friends: others, id };
}

function finishedEvents(): SessionFinishedEvent[] {
  const seen: SessionFinishedEvent[] = [];
  t.services.events.on('session.finished', (e) => seen.push(e));
  return seen;
}

/** Every stored game of the session, as board index and game id. */
const storedBoards = (id: string) =>
  t.services.db
    .select({ board: games.sessionBoard, id: games.id })
    .from(games)
    .where(eq(games.sessionId, id))
    .all()
    .sort((a, b) => a.board - b.board);

/** Fool's mate on `board`: the friend there mates the host. */
async function mateHost(host: Player, friend: Player, id: string, board: string) {
  for (const [p, uci] of [
    [host, 'f2f3'],
    [friend, 'e7e5'],
    [host, 'g2g4'],
    [friend, 'd8h4'],
  ] as const) {
    await move(p, id, board, uci);
  }
}

describe('simul sessions', () => {
  it('needs the host and at least 2 friends to start', async () => {
    const host = t.signIn('1', 'ann');
    const bob = t.signIn('2', 'bob');
    await host.join();
    await bob.join();
    const { id } = await host.api.sessions.create({ room: ROOM, setup: { mode: 'simul', config: untimed } });
    await bob.api.sessions.sit({ id, seatId: 'b1' });
    await bob.api.sessions.ready({ id, ready: true });
    await expect(host.api.sessions.start({ id })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(current(id).status).toBe('waiting');
  });

  it('keeps turns per board: the host moves anywhere it is their turn, friends only on their own board', async () => {
    const { host, friends, id } = await startSimul();
    const [bob, cat] = friends as [Player, Player, Player];

    expect(game(t.services.sessions.view(id, host.user)).boards.map((b) => b.legalMoves.length)).toEqual([20, 20, 20]);
    expect(game(t.services.sessions.view(id, bob.user))).toMatchObject({ role: 'friend', yourBoard: 'b1' });

    await expect(move(bob, id, 'b1', 'e7e5')).rejects.toMatchObject({ code: 'FORBIDDEN', message: "It's not your turn on that board" });
    await move(host, id, 'b1', 'e2e4');
    await move(host, id, 'b3', 'd2d4');
    // Cat sits at b2: b1 isn't hers, and her own board still waits for the host.
    await expect(move(cat, id, 'b1', 'e7e5')).rejects.toMatchObject({ code: 'FORBIDDEN', message: "You're not playing on that board" });
    await expect(move(cat, id, 'b2', 'e7e5')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(move(host, id, 'b1', 'd2d4')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await move(bob, id, 'b1', 'e7e5');

    const hostView = game(t.services.sessions.view(id, host.user));
    expect(hostView.boards.map((b) => b.moves.map((m) => m.san))).toEqual([['e4', 'e5'], [], ['d4']]);
    expect(hostView.boards.map((b) => b.legalMoves.length > 0)).toEqual([true, true, false]);
    expect(game(t.services.sessions.view(id, bob.user)).boards.map((b) => b.legalMoves.length)).toEqual([0, 0, 0]);
    expect(game(current(id))).toMatchObject({ role: null, yourBoard: null });
  });

  it('runs the host clock on a board only while it is the host move there, with twice the base time', async () => {
    const { host, friends, id } = await startSimul(timed(60_000));
    const [bob, cat] = friends as [Player, Player, Player];
    expect(current(id).clocks).toMatchObject({ h1: { remainingMs: 120_000, running: false }, b1: { remainingMs: 60_000, running: false } });

    await move(host, id, 'b1', 'e2e4');
    await move(bob, id, 'b1', 'e7e5');
    await move(host, id, 'b2', 'e2e4');
    t.time.advance(10_000);
    // b1: both moved, the host is to move there. b2: Cat hasn't answered yet, so no clock runs.
    expect(current(id).clocks).toMatchObject({
      h1: { remainingMs: 110_000, running: true },
      b1: { remainingMs: 60_000, running: false },
      h2: { remainingMs: 120_000, running: false },
      b2: { remainingMs: 60_000, running: false },
    });

    await move(cat, id, 'b2', 'e7e5');
    await move(host, id, 'b1', 'g1f3');
    t.time.advance(5_000);
    expect(current(id).clocks).toMatchObject({
      h1: { remainingMs: 110_000, running: false },
      b1: { remainingMs: 55_000, running: true },
      h2: { remainingMs: 115_000, running: true },
      b2: { remainingMs: 60_000, running: false },
    });
  });

  it('ends boards on their own: a flag ends only its board, the session ends with the last one', async () => {
    const finished = finishedEvents();
    const { host, friends, id } = await startSimul(timed(60_000), 2);
    const [bob, cat] = friends as [Player, Player];
    await move(host, id, 'b1', 'e2e4');
    await move(bob, id, 'b1', 'e7e5');
    await move(host, id, 'b1', 'g1f3');
    await move(host, id, 'b2', 'e2e4');
    await move(cat, id, 'b2', 'e7e5');

    // Bob runs out of time on b1 while the host is still thinking on b2.
    t.time.advance(60_000);
    expect(boardOf(id, 'b1').outcome).toEqual({ result: '1-0', termination: 'timeout' });
    expect(current(id).status).toBe('active');
    expect(current(id).clocks).toMatchObject({ h2: { remainingMs: 60_000, running: true }, b2: { remainingMs: 60_000, running: false } });
    expect(finished).toEqual([]);

    await send(cat, id, { type: 'resign', board: 'b2' });
    expect(current(id)).toMatchObject({
      status: 'finished',
      result: { kind: 'win', winners: ['host'], reason: 'simul-score', values: { host: 2, friends: 0 } },
    });
    expect(finished).toHaveLength(1);
  });

  it('finishes with the score and records each board as its own game', async () => {
    const { host, friends, id } = await startSimul();
    const [bob, cat, dan] = friends as [Player, Player, Player];

    // b1: Bob mates the host (fool's mate).
    for (const [p, uci] of [
      [host, 'f2f3'],
      [bob, 'e7e5'],
      [host, 'g2g4'],
      [bob, 'd8h4'],
    ] as const) {
      await move(p, id, 'b1', uci);
    }
    expect(boardOf(id, 'b1').outcome).toEqual({ result: '0-1', termination: 'checkmate' });
    await expect(move(host, id, 'b1', 'e2e4')).rejects.toMatchObject({ message: 'This board is over' });

    // b2: Cat resigns. b3: a draw by agreement after the host offers and Dan accepts.
    await move(host, id, 'b2', 'e2e4');
    await send(cat, id, { type: 'resign', board: 'b2' });
    await move(host, id, 'b3', 'd2d4');
    await move(dan, id, 'b3', 'd7d5');
    await send(host, id, { type: 'draw', board: 'b3', action: 'offer' });
    expect(game(current(id)).score).toEqual({ host: 1, friends: 1 });
    expect(current(id).status).toBe('active');
    await send(dan, id, { type: 'draw', board: 'b3', action: 'accept', offerId: boardOf(id, 'b3').drawOfferId ?? undefined });

    const end = current(id);
    expect(end).toMatchObject({
      status: 'finished',
      result: { kind: 'draw', winners: [], reason: 'simul-score', values: { host: 1.5, friends: 1.5 } },
    });
    expect(end.gameIds).toHaveLength(3);
    const records = end.gameIds.map((g) => t.services.games.get(g));
    expect(records).toEqual([
      expect.objectContaining({
        mode: 'simul',
        sessionId: id,
        result: '0-1',
        termination: 'checkmate',
        moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
        white: { kind: 'user', user: expect.objectContaining({ id: '1' }) },
        black: { kind: 'user', user: expect.objectContaining({ id: '2' }) },
      }),
      expect.objectContaining({
        result: '1-0',
        termination: 'resign',
        black: { kind: 'user', user: expect.objectContaining({ id: '3' }) },
      }),
      expect.objectContaining({
        result: '1/2-1/2',
        termination: 'agreement',
        black: { kind: 'user', user: expect.objectContaining({ id: '4' }) },
      }),
    ]);
  });

  it('stores each board in history as it ends, and the end of the simul stores none twice', async () => {
    const { host, friends, id } = await startSimul();
    const [bob, cat, dan] = friends as [Player, Player, Player];
    await mateHost(host, bob, id, 'b1');

    // The others play on, and Bob's game is already in his history.
    expect(current(id).status).toBe('active');
    const [first] = storedBoards(id);
    expect(storedBoards(id)).toEqual([{ board: 0, id: first?.id }]);
    expect(t.services.games.listForUser('2', 10).games).toEqual([
      expect.objectContaining({ id: first?.id, result: '0-1', termination: 'checkmate' }),
    ]);
    expect(t.services.games.listForUser('3', 10).games).toEqual([]);
    // Bob's board links to it right away.
    expect(boardOf(id, 'b1').gameId).toBe(first?.id);
    expect(boardOf(id, 'b2').gameId).toBeUndefined();

    // More moves elsewhere don't store it again.
    await move(host, id, 'b2', 'e2e4');
    expect(storedBoards(id)).toHaveLength(1);

    await send(cat, id, { type: 'resign', board: 'b2' });
    expect(storedBoards(id).map((g) => g.board)).toEqual([0, 1]);
    await send(dan, id, { type: 'abort', board: 'b3' });

    // b3 was called off: no game. The session's games are the boards stored as they ended.
    const end = current(id);
    expect(end.status).toBe('finished');
    expect(storedBoards(id).map((g) => g.id)).toEqual(end.gameIds);
    expect(end.gameIds[0]).toBe(first?.id);
    expect(game(end).boards.map((b) => b.gameId)).toEqual([...end.gameIds, undefined]);
  });

  it('does not store a board again when the simul ends after a restart', async () => {
    const { host, friends, id } = await startSimul(untimed, 2);
    const [bob, cat] = friends as [Player, Player];
    await mateHost(host, bob, id, 'b1');
    const before = storedBoards(id);
    expect(before).toHaveLength(1);

    await t.restart(60_000);
    for (const p of [host, bob, cat]) await p.join();
    for (const p of [host, bob, cat]) await p.watch(id);
    expect(boardOf(id, 'b1').outcome).toEqual({ result: '0-1', termination: 'checkmate' });
    await move(host, id, 'b2', 'e2e4');
    expect(storedBoards(id)).toEqual(before);

    await send(cat, id, { type: 'resign', board: 'b2' });
    const end = current(id);
    expect(end.status).toBe('finished');
    expect(end.gameIds).toHaveLength(2);
    expect(end.gameIds[0]).toBe(before[0]?.id);
    expect(storedBoards(id).map((g) => g.id)).toEqual(end.gameIds);
  });

  it('stores a board that ended before a restart on a server that did not store it', async () => {
    const { host, friends, id } = await startSimul(untimed, 2);
    const [bob, cat] = friends as [Player, Player];
    await mateHost(host, bob, id, 'b1');
    // The previous release kept neither the game nor its id on the board.
    const row = t.services.db.select().from(gameSessions).where(eq(gameSessions.id, id)).get()!;
    const state = row.state as SimulState;
    const old = { boards: state.boards.map(({ gameId: _, ...b }) => b) };
    t.services.db.update(gameSessions).set({ state: old }).where(eq(gameSessions.id, id)).run();
    t.services.db.delete(gameParticipants).run();
    t.services.db.delete(games).run();

    await t.restart(60_000, { crash: true });
    for (const p of [host, bob, cat]) await p.join();
    for (const p of [host, bob, cat]) await p.watch(id);
    expect(boardOf(id, 'b1').gameId).toBeUndefined();
    await move(host, id, 'b2', 'e2e4');
    const [first] = storedBoards(id);
    expect(storedBoards(id)).toEqual([{ board: 0, id: first?.id }]);
    expect(boardOf(id, 'b1').gameId).toBe(first?.id);

    await send(cat, id, { type: 'resign', board: 'b2' });
    expect(current(id).gameIds).toEqual(storedBoards(id).map((g) => g.id));
    expect(storedBoards(id)).toHaveLength(2);
  });

  it('resumes after a restart with every board and clock where it was', async () => {
    const { host, friends, id } = await startSimul(timed(60_000), 2);
    const [bob, cat] = friends as [Player, Player];
    await move(host, id, 'b1', 'e2e4');
    await move(bob, id, 'b1', 'e7e5');
    await move(host, id, 'b2', 'd2d4');
    t.time.advance(10_000);

    await t.restart(60 * 60_000);
    expect(current(id)).toMatchObject({
      status: 'active',
      // Frozen until everyone is back.
      clocks: { h1: { remainingMs: 110_000, running: false }, h2: { remainingMs: 120_000, running: false } },
    });
    expect(game(current(id)).boards.map((b) => b.moves.length)).toEqual([2, 1]);

    for (const p of [host, bob, cat]) await p.join();
    for (const p of [host, bob, cat]) await p.watch(id);
    await move(cat, id, 'b2', 'd7d5');
    await move(host, id, 'b1', 'g1f3');
    t.time.advance(5_000);
    expect(current(id).clocks).toMatchObject({ h1: { remainingMs: 110_000 }, b1: { remainingMs: 55_000 }, h2: { remainingMs: 115_000 } });
  });
});

describe('simul mode rules', () => {
  const ctx: ModeContext = { now: 1_000, random: () => 0 };
  const host: Actor = { userId: 'h', seatIds: ['host'] };
  const fresh = (config: SimulConfig = untimed): SimulState => simulMode.init(config, ['host', 'b1', 'b2', 'b4'], ctx);

  it('makes a board for every friend and alternates colors when asked', () => {
    expect(fresh().boards.map((b) => [b.seat, b.hostColor])).toEqual([
      ['b1', 'white'],
      ['b2', 'white'],
      ['b4', 'white'],
    ]);
    expect(fresh({ timeControl: null, colors: 'alternate' }).boards.map((b) => b.hostColor)).toEqual(['white', 'black', 'white']);
  });

  it('loses every running board when the host leaves, but only aborts boards that barely started', () => {
    let state = fresh();
    state = simulMode.apply(state, host, { type: 'move', board: 'b1', uci: 'e2e4', ply: 0 }, ctx).state;
    state = simulMode.apply(state, { userId: 'b', seatIds: ['b1'] }, { type: 'move', board: 'b1', uci: 'e7e5', ply: 1 }, ctx).state;
    const left = simulMode.onAbandon(state, 'host', ctx).state;
    expect(left.boards.map((b) => b.outcome)).toEqual([
      { result: '0-1', termination: 'abandoned' },
      { result: null, termination: 'aborted' },
      { result: null, termination: 'aborted' },
    ]);
    // The score travels as numbers, so each viewer reads it in their own language.
    expect(simulMode.result(left)).toEqual({
      kind: 'win',
      winners: ['friends'],
      reason: 'simul-score',
      values: { host: 0, friends: 1 },
    });
  });

  it('is aborted when every board was aborted', () => {
    const state = simulMode.onIdle!(fresh(), ctx).state;
    expect(simulMode.result(state)).toEqual({ kind: 'aborted', winners: [], reason: 'aborted' });
  });
});
