import { START_FEN } from '@rok/rules';
import type { GameRecord } from '@rok/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { DiscordApiError } from '../../platform/discord';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { gameOgMeta, injectOgMeta } from './og';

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

describe('share as a picture', () => {
  it('uploads the board with the player’s own Discord token and returns its CDN URL', async () => {
    const id = await saveMate();
    const url = 'https://cdn.discordapp.com/attachments/1/2/rok-game.png';
    const spy = vi.spyOn(t.discord, 'request').mockResolvedValue({ attachment: { url } });
    expect(await alice.api.share.gameMoment({ gameId: id, accessToken: 'alice-token' })).toEqual({ mediaUrl: url });
    expect(spy).toHaveBeenCalledTimes(1);
    // FakeDiscordApi declares request() without parameters, so the call args need a cast.
    const [path, init, auth] = spy.mock.calls[0] as unknown as [string, RequestInit, unknown];
    expect(path).toBe('/applications/100/attachment');
    expect(auth).toEqual({ bearer: 'alice-token' });
    const file = (init.body as FormData).get('file') as File;
    expect(file.name).toBe('rok-game.png');
    expect([...new Uint8Array(await file.arrayBuffer()).subarray(0, 8)]).toEqual(PNG_SIGNATURE);
  });

  it('refuses Chaos games and unknown games before calling Discord', async () => {
    const spy = vi.spyOn(t.discord, 'request');
    await expect(alice.api.share.gameMoment({ gameId: saveChaos().id, accessToken: 'x' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(alice.api.share.gameMoment({ gameId: 'nope', accessToken: 'x' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('limits each user to one picture per 10 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const id = await saveMate();
    vi.spyOn(t.discord, 'request').mockResolvedValue({ attachment: { url: 'https://cdn.discordapp.com/a.png' } });
    await alice.api.share.gameMoment({ gameId: id, accessToken: 'x' });
    await expect(alice.api.share.gameMoment({ gameId: id, accessToken: 'x' })).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    vi.setSystemTime(Date.now() + 10_000);
    await expect(alice.api.share.gameMoment({ gameId: id, accessToken: 'x' })).resolves.toMatchObject({ mediaUrl: expect.any(String) });
  });

  it('asks to reopen Rok when Discord refuses the token, and reports other failures as a gateway error', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const id = await saveMate();
    const spy = vi.spyOn(t.discord, 'request').mockRejectedValue(new DiscordApiError(401, 'Unauthorized'));
    await expect(alice.api.share.gameMoment({ gameId: id, accessToken: 'old' })).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: expect.stringContaining('Reopen Rok'),
    });
    vi.setSystemTime(Date.now() + 10_000);
    spy.mockRejectedValue(new DiscordApiError(500, 'boom'));
    await expect(alice.api.share.gameMoment({ gameId: id, accessToken: 'x' })).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
  });
});

describe('share info', () => {
  it('gives the public site', async () => {
    expect(await t.anon.share.info()).toEqual({ publicUrl: 'http://localhost:5173' });
  });
});
