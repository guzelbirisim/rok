import { START_FEN } from '@rok/rules';
import { type GameRecord, roomIdOf } from '@rok/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { DiscordApiError } from '../../platform/discord';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { gameOgMeta, injectOgMeta } from './og';
import { ShareService } from './service';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MATE = '[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';

let t: TestContext;
let alice: TestUser;

beforeEach(async () => {
  t = await createTestContext();
  alice = t.signIn('1', 'alice');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  t.close();
});

async function saveMate(): Promise<string> {
  const { id } = await alice.api.games.save({ origin: 'computer', pgn: MATE, white: { kind: 'me' }, black: { kind: 'ai', level: 2 } });
  return id;
}

/** A stored Chaos duel: engine FEN and move ids that chess.js can't replay. */
function saveChaos(): GameRecord {
  return t.services.games.record({
    mode: 'chaos',
    origin: 'live',
    white: { kind: 'user', user: alice.user },
    black: { kind: 'external', name: 'bob' },
    timeControl: null,
    initialFen: 'rnbakbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBAKBNR w KQkq - 0 1',
    moves: ['e2e4', 'e7e5', 'd1h5', 'g8f6', 'h5f7'],
    moveTimes: null,
    result: '1-0',
    termination: 'unknown',
    source: null,
    sessionId: 'chaos-1',
    guildId: null,
    createdAt: 1,
    endedAt: 1,
    meta: { chaos: { variant: 'atomic', guests: true, fog: false, draft: false, label: 'Chaos · Atomic + Guests', reason: 'explosion' } },
  });
}

describe('board image', () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    app = await buildApp(t.services);
  });
  afterEach(() => app.close());

  it('renders a PNG of the final position, cached for good', async () => {
    const id = await saveMate();
    const res = await app.inject({ url: `/api/games/${id}/image.png` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toContain('immutable');
    const png = res.rawPayload;
    expect([...png.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
    expect(png.readUInt32BE(16)).toBe(480); // IHDR width
    expect(png.readUInt32BE(20)).toBe(480);

    const flipped = await app.inject({ url: `/api/games/${id}/image.png?flip=1` });
    expect(flipped.statusCode).toBe(200);
    expect(flipped.rawPayload.equals(png)).toBe(false);
  });

  it('404s for unknown games', async () => {
    expect((await app.inject({ url: '/api/games/nope/image.png' })).statusCode).toBe(404);
  });

  it('has no picture for Chaos games instead of failing on their moves', async () => {
    const res = await app.inject({ url: `/api/games/${saveChaos().id}/image.png` });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ message: 'No board picture for this game' });
  });
});

describe('link preview html', () => {
  it('escapes player names, keeps $ patterns literal and links /games/:id', () => {
    const game: GameRecord = {
      id: 'a"b',
      mode: 'standard',
      origin: 'import',
      white: { kind: 'external', name: '<script>alert(1)</script>' },
      black: { kind: 'external', name: `"$&' onload=x` },
      timeControl: null,
      initialFen: START_FEN,
      moves: ['e2e4', 'e7e5', 'g1f3'],
      moveTimes: null,
      result: '0-1',
      termination: 'resign',
      source: null,
      sessionId: null,
      guildId: null,
      createdAt: 1,
      endedAt: 1,
    };
    const html = injectOgMeta('<html><head><title>Rok</title></head><body></body></html>', gameOgMeta(game, 'https://chess.example'));
    expect(html).not.toContain('<script>');
    expect(html).toContain('<title>&lt;script&gt;alert(1)&lt;/script&gt; vs &quot;$&amp;&#39; onload=x</title>');
    expect(html).toContain('<meta property="og:description" content="&quot;$&amp;&#39; onload=x won by resignation in 2 moves.">');
    expect(html).toContain('<meta property="og:image" content="https://chess.example/api/games/a%22b/image.png">');
    expect(html).toContain('<meta property="og:url" content="https://chess.example/games/a%22b">');
    expect(html.match(/<title>/g)).toHaveLength(1);
  });

  it('leaves the image tags out for Chaos games', () => {
    const html = injectOgMeta(
      '<html><head><title>Rok</title></head><body></body></html>',
      gameOgMeta(saveChaos(), 'https://chess.example'),
    );
    expect(html).not.toContain('og:image');
    expect(html).not.toContain('twitter:image');
    expect(html).toContain('<meta name="twitter:card" content="summary">');
  });
});

describe('post to channel', () => {
  const discordRoom = { kind: 'discord', instanceId: 'i-1' } as const;

  it('refuses to post Chaos games, before calling Discord', async () => {
    enterRoom(alice);
    const spy = vi.spyOn(t.discord, 'request');
    await expect(alice.api.share.postGame({ gameId: saveChaos().id, room: discordRoom })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(spy).not.toHaveBeenCalled();
  });

  function enterRoom(user: TestUser, guildId: string | null = 'guild-1') {
    const id = roomIdOf(discordRoom);
    return t.services.rooms.enter({ id, ref: discordRoom, guildId, channelId: 'chan-1' }, user.user);
  }

  it('rejects users who are not in that Discord room', async () => {
    const id = await saveMate();
    const spy = vi.spyOn(t.discord, 'request');
    await expect(alice.api.share.postGame({ gameId: id, room: discordRoom })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const leave = enterRoom(t.signIn('2', 'bob'));
    await expect(alice.api.share.postGame({ gameId: id, room: discordRoom })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(alice.api.share.postGame({ gameId: id, room: { kind: 'web', code: 'ABCD' } })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    leave();
    expect(spy).not.toHaveBeenCalled();
  });

  it('posts the board to the verified channel', async () => {
    const id = await saveMate();
    enterRoom(alice);
    const spy = vi.spyOn(t.discord, 'request').mockResolvedValue({ id: 'm1' });
    await alice.api.share.postGame({ gameId: id, room: discordRoom });
    expect(spy).toHaveBeenCalledTimes(1);
    // FakeDiscordApi declares request() without parameters, so the call args need a cast.
    const [path, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/channels/chan-1/messages');
    const form = init.body as FormData;
    const payload = JSON.parse(form.get('payload_json') as string);
    expect(payload.embeds[0]).toMatchObject({
      title: 'alice vs Computer (level 2)',
      description: 'alice won by checkmate\n4 moves',
      footer: { text: 'Shared by alice' },
    });
    // PUBLIC_URL is http in tests, so no link button.
    expect(payload.components).toEqual([]);
    expect(payload.embeds[0].url).toBeUndefined();
    const file = form.get('files[0]') as File;
    expect(file.name).toBe('board.png');
    expect([...new Uint8Array(await file.arrayBuffer()).subarray(0, 8)]).toEqual(PNG_SIGNATURE);
  });

  it('adds a replay button when the site is https', async () => {
    const id = await saveMate();
    enterRoom(alice);
    const share = new ShareService({
      publicUrl: 'https://chess.example/',
      games: t.services.games,
      rooms: t.services.rooms,
      discord: t.discord,
    });
    const spy = vi.spyOn(t.discord, 'request').mockResolvedValue({ id: 'm1' });
    await share.postGame(alice.user, { gameId: id, room: discordRoom });
    const [, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse((init.body as FormData).get('payload_json') as string);
    expect(payload.embeds[0].url).toBe(`https://chess.example/games/${id}`);
    expect(payload.components[0].components[0]).toMatchObject({ style: 5, url: `https://chess.example/games/${id}` });
  });

  it('limits each user to one post per 10 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const id = await saveMate();
    enterRoom(alice);
    vi.spyOn(t.discord, 'request').mockResolvedValue({ id: 'm1' });
    await alice.api.share.postGame({ gameId: id, room: discordRoom });
    await expect(alice.api.share.postGame({ gameId: id, room: discordRoom })).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    vi.setSystemTime(Date.now() + 10_000);
    await expect(alice.api.share.postGame({ gameId: id, room: discordRoom })).resolves.toBeUndefined();
  });

  it.each([403, 404])('explains when the bot is not in the server (Discord %i)', async (status) => {
    const id = await saveMate();
    enterRoom(alice);
    vi.spyOn(t.discord, 'request').mockRejectedValue(new DiscordApiError(status, 'Missing Access'));
    await expect(alice.api.share.postGame({ gameId: id, room: discordRoom })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: expect.stringContaining('add the bot'),
    });
  });

  it('reports other Discord failures as a gateway error', async () => {
    const id = await saveMate();
    enterRoom(alice);
    vi.spyOn(t.discord, 'request').mockRejectedValue(new DiscordApiError(500, 'boom'));
    await expect(alice.api.share.postGame({ gameId: id, room: discordRoom })).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
  });

  it('refuses group DMs and unknown games', async () => {
    enterRoom(alice, null);
    await expect(alice.api.share.postGame({ gameId: 'nope', room: discordRoom })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    t.services.rooms.enter({ id: 'd:i-2', ref: { kind: 'discord', instanceId: 'i-2' }, guildId: 'g', channelId: 'c' }, alice.user);
    await expect(alice.api.share.postGame({ gameId: 'nope', room: { kind: 'discord', instanceId: 'i-2' } })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('share info', () => {
  it('gives the public site and a bot invite link', async () => {
    const info = await t.anon.share.info();
    expect(info.publicUrl).toBe('http://localhost:5173');
    const invite = new URL(info.botInviteUrl);
    expect(invite.searchParams.get('client_id')).toBe('100');
    expect(invite.searchParams.get('scope')).toBe('bot');
    expect(invite.searchParams.get('permissions')).toBe('52224');
  });
});
