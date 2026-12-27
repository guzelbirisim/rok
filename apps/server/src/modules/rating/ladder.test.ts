import type { RoomRef, StandardConfig } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from '../../sessions/testing';

let t: LiveTestContext;
let alice: Player;
let bob: Player;

beforeEach(async () => {
  t = await createLiveTestContext();
  alice = t.signIn('1', 'alice');
  bob = t.signIn('2', 'bob');
  await alice.join();
  await bob.join();
});

afterEach(() => t.close());

const RAPID: StandardConfig = { timeControl: { initialMs: 600_000, incrementMs: 0 }, color: 'white', rated: true };

/** Alice (white) challenges Bob; they play `moves`, then `quitter` resigns. Returns the session id. */
async function game(config: StandardConfig, quitter: Player | null, moves = ['e2e4', 'e7e5'], room: RoomRef = ROOM): Promise<string> {
  const challenge = await alice.api.lobby.challenge({ room, to: bob.id, setup: { mode: 'standard', config } });
  const { sessionId: id } = await bob.api.lobby.accept({ id: challenge.id });
  const send = (who: Player, command: Parameters<Player['api']['sessions']['command']>[0]['command']) =>
    who.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command });
  for (const [ply, uci] of moves.entries()) await send(ply % 2 === 0 ? alice : bob, { type: 'move', uci, ply });
  if (quitter) await send(quitter, { type: 'resign' });
  return id;
}

const gameIdOf = (sessionId: string) => t.services.sessions.view(sessionId, null).gameIds[0]!;

describe('player ratings', () => {
  it('moves both players once a rated game ends, by the same amount for two newcomers', async () => {
    const id = gameIdOf(await game(RAPID, bob));
    const change = await alice.api.rating.game({ id });
    expect(change).toMatchObject({
      pool: 'rapid',
      overall: { white: { before: { rating: 800, provisional: true } }, black: { before: { rating: 800, provisional: true } } },
      server: null,
    });
    const gain = change!.overall.white.after.rating - 800;
    expect(gain).toBeGreaterThan(100);
    expect(change!.overall.black.after.rating).toBe(800 - gain);

    const [rapid, ...others] = await t.base.anon.rating.player({ userId: alice.id });
    expect(others).toEqual([]);
    expect(rapid).toMatchObject({ pool: 'rapid', rating: 800 + gain, games: 1, wins: 1, losses: 0, peak: null, history: [800 + gain] });
    // Another speed starts afresh, and a casual game shows no ratings.
    const blitz = await game({ ...RAPID, timeControl: { initialMs: 180_000, incrementMs: 0 } }, null);
    expect(await bob.api.rating.seats({ sessionId: blitz })).toEqual({
      1: { rating: 800, provisional: true },
      2: { rating: 800, provisional: true },
    });
    await bob.api.sessions.command({ id: blitz, rev: t.services.sessions.view(blitz, null).rev, command: { type: 'resign' } });
    const casual = await game({ ...RAPID, rated: false }, null);
    expect(await bob.api.rating.seats({ sessionId: casual })).toEqual({});
  });

  it('counts a game only once, also when its end is reported again', async () => {
    let event: unknown;
    t.services.events.on('session.finished', (e) => {
      event = e;
    });
    await game(RAPID, bob);
    const before = await alice.api.rating.player({ userId: alice.id });
    t.services.events.emit('session.finished', event as never);
    expect(await alice.api.rating.player({ userId: alice.id })).toEqual(before);
  });

  it('leaves casual, untimed, older and aborted games out', async () => {
    const ids = [
      await game({ ...RAPID, rated: false }, bob),
      await game({ ...RAPID, timeControl: null }, bob),
      await game({ timeControl: RAPID.timeControl, color: 'white' }, bob),
    ];
    for (const id of ids) expect(await alice.api.rating.game({ id: gameIdOf(id) })).toBeNull();
    const aborted = await game(RAPID, null, []);
    await alice.api.sessions.command({ id: aborted, rev: t.services.sessions.view(aborted, null).rev, command: { type: 'abort' } });
    expect(await alice.api.rating.player({ userId: alice.id })).toEqual([]);
  });

  it('has no takebacks in a rated game', async () => {
    const id = await game(RAPID, null);
    const view = t.services.sessions.view(id, alice.user);
    if (view.mode !== 'standard') throw new Error('not a standard game');
    expect(view.game?.canUndo).toBe(false);
    await expect(alice.api.sessions.command({ id, rev: view.rev, command: { type: 'undo', action: 'offer' } })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('ranks settled players and lists newcomers without a rank', async () => {
    const sessionIds: string[] = [];
    for (let i = 0; i < 10; i++) {
      sessionIds.push(await game(RAPID, i % 5 === 0 ? alice : bob));
      t.time.advance(1000);
    }
    const carol = t.signIn('3', 'carol');
    const board = await carol.api.rating.board({ scope: 'global', pool: 'rapid' });
    expect(board.entries.map((e) => [e.rank, e.user.name, e.games, e.provisional])).toEqual([
      [1, 'alice', 10, false],
      [2, 'bob', 10, false],
    ]);
    expect(board.me).toBeNull();
    expect((await bob.api.rating.board({ scope: 'global', pool: 'rapid' })).me).toMatchObject({ rank: 2 });
    expect((await bob.api.rating.board({ scope: 'global', pool: 'bullet' })).entries).toEqual([]);
    await expect(alice.api.rating.board({ scope: 'guild', pool: 'rapid' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });

    const [mine] = await alice.api.rating.player({ userId: alice.id });
    expect(mine).toMatchObject({ provisional: false, wins: 8, losses: 2 });
    expect(mine!.peak).toBeGreaterThanOrEqual(mine!.rating);
    expect(mine!.history).toHaveLength(10);
  });

  it('gives every Discord server its own ratings beside the overall ones', async () => {
    const server = (n: number): RoomRef => ({ kind: 'discord', instanceId: `inst-${n}` });
    for (const n of [1, 2]) t.base.discord.addInstance(`inst-${n}`, ['1', '2'], { guildId: `g${n}` });
    const inFirst = [await alice.join(server(1)), await bob.join(server(1))];
    const first = await game(RAPID, bob, undefined, server(1));
    const change = (await alice.api.rating.game({ id: gameIdOf(first) }))!;
    // The first game anywhere moves both the same way.
    expect(change.server).toEqual(change.overall);
    const [here] = await alice.api.rating.player({ userId: '1', scope: 'guild' });
    expect(here).toMatchObject({ games: 1, wins: 1 });
    for (const { leave } of inFirst) await leave();

    for (const p of [alice, bob]) await p.join(server(2));
    t.time.advance(1000);
    const second = await game(RAPID, alice, undefined, server(2));
    // The second server starts at 800, whatever happened elsewhere.
    expect((await alice.api.rating.game({ id: gameIdOf(second) }))!.server!.white.before).toEqual({ rating: 800, provisional: true });
    expect((await bob.api.rating.seats({ sessionId: second }))['1']!.rating).toBeLessThan(800);
    expect(await alice.api.rating.player({ userId: '1', scope: 'guild' })).toMatchObject([{ games: 1, losses: 1 }]);
    expect(await alice.api.rating.player({ userId: '1' })).toMatchObject([{ games: 2, wins: 1, losses: 1 }]);
    const board = async (scope: 'guild' | 'global') =>
      (await alice.api.rating.board({ scope, pool: 'rapid' })).entries.map((e) => [e.user.name, e.games]);
    expect(await board('guild')).toEqual([
      ['bob', 1],
      ['alice', 1],
    ]);
    expect((await board('global')).map(([, games]) => games)).toEqual([2, 2]);
  });

  it('keeps ratings over a restart', async () => {
    await game(RAPID, bob);
    const before = await alice.api.rating.player({ userId: alice.id });
    await t.restart(1000);
    expect(await alice.api.rating.player({ userId: alice.id })).toEqual(before);
  });
});
