import { chaos } from '@rok/rules';
import { CHAOS_FFA_MOVE_MS, type ChaosFfaConfig, type ChaosFfaView, type SessionView } from '@rok/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gameSessions } from '../../db/schema';
import { RECONNECT_GRACE_MS } from '../../sessions/service';
import { createLiveTestContext, type LiveTestContext, type Player } from '../../sessions/testing';
import type { ChaosCore } from '../chaos/core';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

const PLAIN: ChaosFfaConfig = { mutators: { variant: 'standard', guests: false, fog: false, draft: false } };

const sessionView = (id: string, p?: Player | null): SessionView => t.services.sessions.view(id, p?.user ?? null);

function ffa(view: SessionView): ChaosFfaView {
  if (view.mode !== 'chaosffa' || !view.game) throw new Error('No chaos free-for-all in this view');
  return view.game;
}

const game = (id: string, p?: Player | null) => ffa(sessionView(id, p));

/** Players seated in `seats` at a Chaos Free-for-all table, started, with the game open. */
async function startTable(seats: string[], config: ChaosFfaConfig = PLAIN) {
  const players: Player[] = [];
  for (const [i] of seats.entries()) {
    const p = t.signIn(String(i + 1), `p${i + 1}`);
    await p.join();
    players.push(p);
  }
  const host = players[0]!;
  const id = t.services.sessions.createTable(host.user, t.services.rooms.get('w:room1')!, 'chaosffa', config, seats[0]);
  for (const [i, p] of players.entries()) {
    if (i === 0) continue;
    await p.api.sessions.sit({ id, seatId: seats[i]! });
    await p.api.sessions.ready({ id, ready: true });
  }
  await host.api.sessions.start({ id });
  for (const p of players) await p.watch(id);
  return { id, players };
}

const send = (p: Player, id: string, command: Parameters<Player['api']['sessions']['command']>[0]['command']) =>
  p.api.sessions.command({ id, rev: sessionView(id).rev, command });

/** The mover plays their first legal move. */
async function moveFirst(p: Player, id: string) {
  const g = game(id, p);
  await send(p, id, { type: 'move', id: g.board!.moves[0]!.id, ply: g.ply });
}

const cells = (board: string) => chaos.decodeBoard(chaos.BOARD_CROSS, board);
const countOf = (board: string, army: string) => cells(board).filter((c) => c && c !== 'fog' && c.army === army).length;

describe('chaos free-for-all', () => {
  it('plays three armies clockwise, plays a random move on timeout, and the last one standing wins', async () => {
    const { id, players } = await startTable(['red', 'blue', 'yellow']);
    const [red, blue, yellow] = players as [Player, Player, Player];
    expect(game(id).config.armies).toEqual(['red', 'blue', 'yellow']);
    expect(game(id)).toMatchObject({ phase: 'play', board: { turn: 'red' }, deadlineAt: t.time.now() + CHAOS_FFA_MOVE_MS });
    expect(sessionView(id).clocks).toBeNull();

    await expect(send(blue, id, { type: 'move', id: 'e2e3', ply: 0 })).rejects.toMatchObject({ message: "It's not your turn" });
    await moveFirst(red, id);
    expect(game(id).board?.turn).toBe('blue');

    // Blue thinks too long: a random legal move is played for them.
    t.time.advance(CHAOS_FFA_MOVE_MS - 1);
    expect(game(id).board?.turn).toBe('blue');
    t.time.advance(1);
    expect(game(id).moves.map((m) => [m.army, m.auto])).toEqual([
      ['red', false],
      ['blue', true],
    ]);
    expect(game(id)).toMatchObject({ board: { turn: 'yellow' }, deadlineAt: t.time.now() + CHAOS_FFA_MOVE_MS });

    // Yellow resigns on their turn: their pieces turn to stones and Red is up.
    await send(yellow, id, { type: 'resign' });
    const board = game(id).board!;
    expect(countOf(board.board, 'yellow')).toBe(0);
    expect(countOf(board.board, 'grey')).toBe(16);
    expect(board).toMatchObject({
      turn: 'red',
      armies: expect.arrayContaining([expect.objectContaining({ id: 'yellow', out: 'resigned' })]),
    });
    expect(sessionView(id).status).toBe('active');

    // Leaving knocks Blue out, and Red is the last one standing.
    await blue.api.sessions.leave({ id });
    expect(sessionView(id)).toMatchObject({
      status: 'finished',
      result: { kind: 'win', winners: ['red'], reason: 'last-standing' },
      gameIds: [],
    });
    expect(game(id, red)).toMatchObject({ phase: 'over', deadlineAt: null });
  });

  it('goes around four armies under fog, hiding the others from players and spectators but not from the knocked out', async () => {
    const { id, players } = await startTable(['red', 'blue', 'yellow', 'green'], {
      mutators: { variant: 'atomic', guests: true, fog: true, draft: false },
    });
    const [red, , yellow, green] = players as [Player, Player, Player, Player];
    const turns: string[] = [];
    for (let i = 0; i < 4; i++) {
      turns.push(game(id).board!.turn!);
      t.time.advance(CHAOS_FFA_MOVE_MS);
    }
    expect(turns).toEqual(['red', 'blue', 'yellow', 'green']);
    expect(game(id).board?.turn).toBe('red');

    const redView = game(id, red);
    expect(redView.board).toMatchObject({ fogged: true, viewer: 'red' });
    // Every square Red is sent matches the real board (the stored game); the rest is fog, including most of Yellow's army.
    const stored = t.services.db.select({ state: gameSessions.state }).from(gameSessions).where(eq(gameSessions.id, id)).get();
    // The row holds the mode's state as the session engine wrote it.
    const state = stored?.state as ChaosCore;
    const realBoard = chaos.viewFor(state.game!, null).board;
    const truth = cells(realBoard);
    const seen = cells(redView.board!.board);
    expect(seen.every((cell, sq) => cell === 'fog' || JSON.stringify(cell) === JSON.stringify(truth[sq]))).toBe(true);
    expect(seen.filter((c) => c === 'fog').length).toBeGreaterThan(100);
    expect(countOf(redView.board!.board, 'yellow')).toBeLessThan(countOf(realBoard, 'yellow'));
    expect(redView.moves.map((m) => m.san).slice(1)).toEqual(['?', '?', '?']);
    expect(game(id, null).board!.board.replaceAll(/[?/\d]/g, '')).toBe('');
    // A spectator could be a player's second account: blind too, moves included, until the game is over.
    const spectator = game(id, t.signIn('9'));
    expect(spectator.board!.board.replaceAll(/[?/\d]/g, '')).toBe('');
    expect(spectator.moves.every((m) => m.san === '?')).toBe(true);

    await send(yellow, id, { type: 'resign' });
    expect(game(id, yellow).board).toMatchObject({ fogged: false });
    expect(game(id, green).board).toMatchObject({ fogged: true });
    expect(game(id, yellow).moves.every((m) => m.san !== '?')).toBe(true);
  });

  it('drafts in secret, knocks out whoever left during the draft, and starts the move timer after it', async () => {
    const { id, players } = await startTable(['red', 'blue', 'yellow'], {
      mutators: { variant: 'standard', guests: false, fog: false, draft: true },
    });
    const [red, blue, yellow] = players as [Player, Player, Player];
    expect(game(id)).toMatchObject({ phase: 'draft', deadlineAt: null, draft: { placement: 'free' } });
    await send(red, id, { type: 'buy', purchase: { q: 4 } });
    await send(red, id, { type: 'ready', ready: true });
    expect(game(id, blue).draft?.armies.find((a) => a.army === 'red')).toEqual({
      army: 'red',
      ready: true,
      hidden: true,
      purchase: null,
      placement: null,
    });
    // Nor can a signed-in spectator (a second account of Blue's, say).
    expect(game(id, t.signIn('9')).draft?.armies.find((a) => a.army === 'red')).toMatchObject({ hidden: true, purchase: null });
    await yellow.api.sessions.leave({ id });
    expect(game(id).phase).toBe('draft');
    await send(blue, id, { type: 'ready', ready: true });

    const view = game(id, red);
    expect(view).toMatchObject({ phase: 'play', deadlineAt: t.time.now() + CHAOS_FFA_MOVE_MS, board: { turn: 'red' } });
    // Red's four queens, the king, and what Ready bought with the 3 points left.
    expect(countOf(view.board!.board, 'red')).toBe(1 + chaos.purchaseCount(chaos.autoComplete({ q: 4 })));
    expect(view.board?.armies.find((a) => a.id === 'yellow')?.out).toBe('abandoned');
    expect(sessionView(id).status).toBe('active');
  });

  it('resumes after a restart with the move timer shifted by the downtime', async () => {
    const { id, players } = await startTable(['red', 'blue', 'yellow']);
    await moveFirst(players[0]!, id);
    t.time.advance(10_000);
    await t.restart(60_000);
    // Nobody comes back: the game stays frozen for the reconnect grace, then goes on.
    t.time.advance(RECONNECT_GRACE_MS);
    expect(game(id)).toMatchObject({ board: { turn: 'blue' }, deadlineAt: t.time.now() + CHAOS_FFA_MOVE_MS - 10_000 });
    t.time.advance(CHAOS_FFA_MOVE_MS - 10_000);
    expect(game(id).board?.turn).toBe('yellow');
  });
});
