import { BOARD_MIN_OPPONENTS, type RoomRef, type StandardConfig } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext, type Player, ROOM } from '../../sessions/testing';
import { EVERYWHERE, playerRatings, ratingChanges } from './schema';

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
async function game(
  config: StandardConfig,
  quitter: Player | null,
  moves = ['e2e4', 'e7e5'],
  room: RoomRef = ROOM,
  black: Player = bob,
): Promise<string> {
  const challenge = await alice.api.lobby.challenge({ room, to: black.id, setup: { mode: 'standard', config } });
  const { sessionId: id } = await black.api.lobby.accept({ id: challenge.id });
  const send = (who: Player, command: Parameters<Player['api']['sessions']['command']>[0]['command']) =>
    who.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command });
  for (const [ply, uci] of moves.entries()) await send(ply % 2 === 0 ? alice : black, { type: 'move', uci, ply });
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

  it('tells the history game by game, and a tier only the first time it is reached', async () => {
    // Alice settled at 998, a whisker under Silver.
    const at = t.time.now() - 1_000;
    const base = { userId: alice.id, serverId: EVERYWHERE, pool: 'rapid' as const };
    const counts = { wins: 9, draws: 0, losses: 9, peak: 998, opponents: 9 };
    t.services.db
      .insert(playerRatings)
      .values({ ...base, rating: 998, sd: 60, ...counts, updatedAt: at })
      .run();
    t.services.db
      .insert(ratingChanges)
      .values({ ...base, gameId: 'old', ratingBefore: 988, sdBefore: 60, ratingAfter: 998, sdAfter: 60, at })
      .run();
    const first = gameIdOf(await game(RAPID, bob));
    const change = await alice.api.rating.game({ id: first });
    expect(change!.overall.white.after.rating).toBeGreaterThanOrEqual(1000);
    // Bob is still settling, so he has no tier to reach.
    expect(change!.newTier).toEqual({ white: true, black: false });
    t.time.advance(1_000);
    const second = gameIdOf(await game(RAPID, bob));
    expect((await alice.api.rating.game({ id: second }))!.newTier.white).toBe(false);

    const history = await t.base.anon.rating.history({ userId: alice.id, scope: 'global', pool: 'rapid' });
    expect(history.map((h) => [h.gameId, h.opponent?.name ?? null])).toEqual([
      ['old', null],
      [first, 'bob'],
      [second, 'bob'],
    ]);
    expect(history[0]).toMatchObject({ rating: 998, change: 10 });
    expect(history[1]!.change).toBe(history[1]!.rating - 998);
  });

  it("doesn't cheer a loss that settles a rating", async () => {
    const counts = { wins: 3, draws: 0, losses: 3, peak: null, opponents: 3 };
    t.services.db
      .insert(playerRatings)
      .values({ userId: alice.id, serverId: EVERYWHERE, pool: 'rapid', rating: 1200, sd: 151, ...counts, updatedAt: t.time.now() })
      .run();
    const change = await alice.api.rating.game({ id: gameIdOf(await game(RAPID, alice)) });
    expect(change!.overall.white.after.provisional).toBe(false);
    expect(change!.newTier.white).toBe(false);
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

  it('gives a place for settled ratings against enough different people', async () => {
    const others: Player[] = [];
    for (let i = 0; i < BOARD_MIN_OPPONENTS; i++) {
      const p = t.signIn(`1${i}`, `guest${i}`);
      await p.join();
      others.push(p);
    }
    for (let round = 0; round < 4; round++) {
      for (const [i, p] of others.entries()) {
        // Alone against Alice, nobody else reaches the minimum of opponents.
        await game(RAPID, round === 0 && i < 2 ? alice : p, undefined, ROOM, p);
        t.time.advance(1000);
        if (round === 0 && i < BOARD_MIN_OPPONENTS - 1) {
          const { me } = await alice.api.rating.board({ scope: 'global', pool: 'rapid' });
          expect(me).toMatchObject({ rank: null, opponents: i + 1 });
        }
      }
    }
    const carol = t.signIn('3', 'carol');
    const board = await carol.api.rating.board({ scope: 'global', pool: 'rapid' });
    expect(board.entries[0]).toMatchObject({ rank: 1, user: { name: 'alice' }, games: 20, provisional: false, opponents: 5 });
    expect(board.entries.slice(1).map((e) => e.rank)).toEqual([null, null, null, null, null]);
    expect(board.me).toBeNull();
    expect((await bob.api.rating.board({ scope: 'global', pool: 'bullet' })).entries).toEqual([]);
    await expect(alice.api.rating.board({ scope: 'guild', pool: 'rapid' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });

    const [mine] = await alice.api.rating.player({ userId: alice.id });
    expect(mine).toMatchObject({ provisional: false, wins: 18, losses: 2 });
    expect(mine!.peak).toBeGreaterThanOrEqual(mine!.rating);
    expect(mine!.history).toHaveLength(20);

    // Hiding takes you off for others; you still see your own row.
    await alice.api.hub.setPrefs({ hideFromBoard: true });
    expect((await carol.api.rating.board({ scope: 'global', pool: 'rapid' })).entries.map((e) => e.user.name)).not.toContain('alice');
    expect((await alice.api.rating.board({ scope: 'global', pool: 'rapid' })).me).toMatchObject({ rank: null, games: 20 });
    await alice.api.hub.setPrefs({ hideFromBoard: false });
    await t.signIn('99', 'boss').api.maintain.suspend({ userId: alice.id, days: 1, reason: 'engine' });
    expect((await carol.api.rating.board({ scope: 'global', pool: 'rapid' })).entries.map((e) => e.user.name)).not.toContain('alice');
  });

  it('counts the same two people less and less over a day, and fully again the next', async () => {
    const weightOf = async (id: string) => (await alice.api.rating.game({ id: gameIdOf(id) }))!.weight;
    const weights: number[] = [];
    for (let i = 0; i < 5; i++) weights.push(await weightOf(await game(RAPID, i % 2 ? alice : bob)));
    expect(weights).toEqual([1, 1, 0.5, 0.25, 0.1]);
    // Another speed doesn't start the count over; another day does.
    expect(await weightOf(await game({ ...RAPID, timeControl: { initialMs: 180_000, incrementMs: 0 } }, bob))).toBe(0.1);
    t.time.advance(24 * 60 * 60_000);
    expect(await weightOf(await game(RAPID, bob))).toBe(1);
  });

  it('starts a new player at the level they picked, until their first rated game', async () => {
    expect(await alice.api.hub.prefs()).toMatchObject({ startLevel: null, canPickLevel: true });
    await alice.api.hub.setPrefs({ startLevel: 'strong' });
    const id = gameIdOf(await game(RAPID, bob));
    expect((await alice.api.rating.game({ id }))!.overall).toMatchObject({
      white: { before: { rating: 1600, provisional: true } },
      black: { before: { rating: 800 } },
    });
    expect((await alice.api.hub.prefs()).canPickLevel).toBe(false);
    await expect(alice.api.hub.setPrefs({ startLevel: 'new' })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it("doesn't rate games against a suspended player", async () => {
    await t.signIn('99', 'boss').api.maintain.suspend({ userId: bob.id, days: 1, reason: 'engine' });
    await game(RAPID, bob);
    expect(await alice.api.rating.player({ userId: alice.id })).toEqual([]);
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
