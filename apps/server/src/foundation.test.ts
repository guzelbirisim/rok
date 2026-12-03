import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, feed, type TestContext } from './testing';

let t: TestContext;

beforeEach(async () => {
  t = await createTestContext();
});

afterEach(() => t.close());

describe('auth', () => {
  it('rejects anonymous callers and returns the signed-in user', async () => {
    await expect(t.anon.auth.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    const { user, api } = t.signIn('1', 'alice');
    expect(await api.auth.me()).toEqual(user);
  });
});

describe('games', () => {
  it('saves a computer game from PGN, lists it for the player and serves it publicly', async () => {
    const { user, api } = t.signIn('1', 'alice');
    const { id } = await api.games.save({
      origin: 'computer',
      pgn: '[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0',
      white: { kind: 'me' },
      black: { kind: 'ai', level: 2 },
    });
    const game = await t.anon.games.get({ id });
    expect(game).toMatchObject({ result: '1-0', termination: 'checkmate', white: { kind: 'user', user }, black: { kind: 'ai', level: 2 } });
    expect(game.moves).toEqual(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']);
    const page = await api.games.list({});
    expect(page.items.map((g) => g.id)).toEqual([id]);
  });

  it('refuses a computer game without the caller on either side', async () => {
    const { api } = t.signIn('1');
    await expect(
      api.games.save({ origin: 'computer', pgn: '1. e4 e5', white: { kind: 'ai', level: 1 }, black: { kind: 'ai', level: 2 } }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('rooms', () => {
  it('tracks who is present while their room subscription is open', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const room = { kind: 'web', code: 'abcd' } as const;

    const aliceStop = new AbortController();
    const aliceFeed = feed(await alice.connect(aliceStop.signal).rooms.watch({ room }));
    expect((await aliceFeed.next()).members.map((m) => m.name)).toEqual(['alice']);

    const bobStop = new AbortController();
    const bobFeed = feed(await bob.connect(bobStop.signal).rooms.watch({ room }));
    await bobFeed.next();
    expect((await aliceFeed.next()).members.map((m) => m.name).sort()).toEqual(['alice', 'bob']);

    bobStop.abort();
    await bobFeed.next().catch(() => undefined);
    expect((await aliceFeed.next()).members.map((m) => m.name)).toEqual(['alice']);
    aliceStop.abort();
  });

  it('only admits users listed in the Discord activity instance', async () => {
    t.discord.addInstance('i-1', ['1']);
    const inside = t.signIn('1');
    const inFeed = feed(await inside.api.rooms.watch({ room: { kind: 'discord', instanceId: 'i-1' } }));
    expect((await inFeed.next()).roomId).toBe('d:i-1');
    expect(t.services.rooms.get('d:i-1')?.guildId).toBe('guild-1');

    const outside = t.signIn('2');
    const denied = feed(await outside.api.rooms.watch({ room: { kind: 'discord', instanceId: 'i-1' } }));
    await expect(denied.next()).rejects.toMatchObject({ code: 'FORBIDDEN' });
  }, 10_000);
});
