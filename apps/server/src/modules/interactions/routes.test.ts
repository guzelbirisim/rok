import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { dailyAttempts, discordCommunities } from '../../db/schema';
import { DiscordApiError } from '../../platform/discord';
import { createTestContext, type TestContext } from '../../testing';
import { LAUNCH_INTENT_TTL_MS, LaunchIntents, parsePlayCustomId } from './launches';
import { freshTimestamp, INTERACTION_DEDUPE_MS, SeenInteractions } from './routes';

let t: TestContext;
let app: FastifyInstance;
let privateKey: KeyObject;

beforeEach(async () => {
  t = await createTestContext();
  const pair = generateKeyPairSync('ed25519');
  privateKey = pair.privateKey;
  // The raw key is the last 32 bytes of its SPKI encoding, as the Portal shows it (hex).
  const publicKeyHex = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
  app = await buildApp({ ...t.services, env: { ...t.services.env, DISCORD_PUBLIC_KEY: publicKeyHex } });
});

afterEach(async () => {
  await app.close();
  t.close();
});

let nextId = 1;

/** Signs and posts an interaction; each gets a fresh id unless the body has one. */
function send(body: object, signWith: KeyObject | null = privateKey, timestamp = String(Math.floor(Date.now() / 1000))) {
  const raw = JSON.stringify({ id: String(nextId++), ...body });
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-signature-timestamp': timestamp };
  if (signWith) headers['x-signature-ed25519'] = sign(null, Buffer.from(timestamp + raw), signWith).toString('hex');
  return app.inject({ method: 'POST', url: '/api/discord/interactions', headers, payload: raw });
}

const button = (customId: string, userId = '42') => ({
  type: 3,
  data: { custom_id: customId, component_type: 2 },
  member: { user: { id: userId } },
});

describe('POST /api/discord/interactions', () => {
  it('refuses requests without a valid signature', async () => {
    expect((await send({ type: 1 }, null)).statusCode).toBe(401);
    expect((await send({ type: 1 }, generateKeyPairSync('ed25519').privateKey)).statusCode).toBe(401);

    // A signature over different bytes than the ones sent.
    const signed = sign(null, Buffer.from('1765000000{"type":1}'), privateKey).toString('hex');
    const tampered = await app.inject({
      method: 'POST',
      url: '/api/discord/interactions',
      headers: { 'content-type': 'application/json', 'x-signature-timestamp': '1765000000', 'x-signature-ed25519': signed },
      payload: '{"type": 1}',
    });
    expect(tampered.statusCode).toBe(401);
  });

  it('refuses stale or future timestamps and replayed interaction ids', async () => {
    const now = Math.floor(Date.now() / 1000);
    expect((await send({ type: 1 }, privateKey, String(now - 6 * 60))).statusCode).toBe(401);
    expect((await send({ type: 1 }, privateKey, String(now + 6 * 60))).statusCode).toBe(401);
    expect((await send({ type: 1 }, privateKey, String(now - 4 * 60))).statusCode).toBe(200);

    const first = await send({ id: 'interaction-1', ...button('rok:play:/daily') });
    expect(first.json()).toEqual({ type: 12 });
    expect(t.services.launches.take('42')).toBe('/daily');
    const replay = await send({ id: 'interaction-1', ...button('rok:play:/daily') });
    expect(replay.statusCode).toBe(401);
    expect(t.services.launches.take('42')).toBeNull();
  });

  it('answers PING with PONG', async () => {
    const res = await send({ type: 1 });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ type: 1 });
  });

  it('launches the Activity from the entry point command, called launch or rok, with its follow-ups', async () => {
    const launched = vi.spyOn(t.services.daily.cards, 'launched');
    expect((await send({ type: 2, data: { type: 4, name: 'launch' }, user: { id: '7' } })).json()).toEqual({ type: 12 });
    const rok = { type: 2, token: 'tok-rok', channel_id: 'c1', data: { type: 4, name: 'rok' }, user: { id: '7', username: 'ada' } };
    expect((await send(rok)).json()).toEqual({ type: 12 });
    expect(launched).toHaveBeenCalledWith(expect.objectContaining({ token: 'tok-rok', userId: '7', channelId: 'c1' }));
  });

  it('launches the Activity from Play now! and opens its path once at sign-in', async () => {
    expect((await send(button('rok:play:/daily'))).json()).toEqual({ type: 12 });
    vi.spyOn(t.discord, 'exchangeCode').mockResolvedValue({ access_token: 'discord-access', scope: 'identify' });
    vi.spyOn(t.discord, 'getCurrentUser').mockResolvedValue({ id: '42', username: 'alice', global_name: 'Alice', avatar: null });

    expect(await t.anon.auth.activity({ code: 'abc' })).toMatchObject({ user: { id: '42' }, launchPath: '/daily' });
    expect(await t.anon.auth.activity({ code: 'abc' })).not.toHaveProperty('launchPath');
  });

  it('opens the home screen for a plain Play now!, and refuses other components', async () => {
    expect((await send(button('rok:play', '43'))).json()).toEqual({ type: 12 });
    expect(t.services.launches.take('43')).toBeNull();
    for (const id of ['other', 'rok:play://evil.example', 'rok:playx']) {
      expect((await send(button(id))).json()).toMatchObject({ type: 4, data: { flags: 64 } });
    }
    expect(t.services.launches.take('42')).toBeNull();
  });

  it('records where Rok was launched: a server with its language, a group DM with its name and size, a DM by id only', async () => {
    const launch = { type: 2, data: { type: 4, name: 'launch' } };
    const user = { id: '7', username: 'ada' };
    await send({
      ...launch,
      guild_id: 'g1',
      guild: { id: 'g1', locale: 'tr', features: [] },
      channel: { id: 'c1', type: 2 },
      context: 0,
      member: { user },
    });
    await send({
      ...launch,
      channel: { id: 'gdm1', type: 3, name: 'Chess night', recipients: [user, { id: '8' }, { id: '9' }] },
      context: 2,
      user,
    });
    await send({ ...launch, channel: { id: 'dm1', type: 1, name: 'ignored', recipients: [{ id: '8' }] }, context: 2, user });
    await send({ ...launch, channel_id: 'pc1', context: 2, user });

    const rows = t.services.db.select().from(discordCommunities).orderBy(discordCommunities.id).all();
    expect(
      rows.map(({ id, kind, name, nameSource, memberCount, locale }) => ({ id, kind, name, nameSource, memberCount, locale })),
    ).toEqual([
      { id: 'dm1', kind: 'dm', name: null, nameSource: 'none', memberCount: null, locale: null },
      { id: 'g1', kind: 'guild', name: null, nameSource: 'none', memberCount: null, locale: 'tr' },
      { id: 'gdm1', kind: 'group_dm', name: 'Chess night', nameSource: 'interaction', memberCount: 3, locale: null },
      { id: 'pc1', kind: 'private', name: null, nameSource: 'none', memberCount: null, locale: null },
    ]);
  });
});

describe('slash commands', () => {
  const command = (name: string, userId = '42', extra: object = {}) => ({
    type: 2,
    token: `tok-${name}`,
    guild_id: 'g1',
    channel_id: 'c1',
    data: { type: 1, name },
    member: { user: { id: userId, username: `user${userId}`, global_name: 'Alice' } },
    ...extra,
  });
  const row = { type: 1, components: [{ type: 2, style: 1, label: 'Play now!', custom_id: 'rok:play:/daily' }] };

  /** Starts today's quest for `userId`, then sets `change` on the attempt. */
  async function attempt(userId: string, change: Partial<typeof dailyAttempts.$inferInsert>) {
    const { number } = await t.signIn(userId, 'Alice').api.daily.start();
    t.services.db.update(dailyAttempts).set(change).run();
    return number;
  }

  it('/quest opens the Activity at the Daily quest, with the launch follow-ups', async () => {
    const launched = vi.spyOn(t.services.daily.cards, 'launched');
    expect((await send(command('quest'))).json()).toEqual({ type: 12 });
    expect(t.services.launches.take('42')).toBe('/daily');
    expect(launched).toHaveBeenCalledWith(expect.objectContaining({ token: 'tok-quest', userId: '42', guildId: 'g1' }));
  });

  it('/arena-results turns the posts on and off, and says what is missing when Rok cannot write there', async () => {
    const post = vi.spyOn(t.discord, 'createMessage').mockResolvedValue({ id: 'm1' });
    const ask = async (extra: object = {}) => (await send(command('arena-results', '42', extra))).json().data;
    expect(await ask()).toMatchObject({ content: 'Done. Open Arena results will show up here every day.', flags: 64 });
    expect(post).toHaveBeenCalledWith('c1', expect.objectContaining({ content: expect.stringContaining('posted here every day') }));
    expect(await ask()).toMatchObject({ content: 'Done. No more Open Arena results in this channel.' });
    post.mockRejectedValue(new DiscordApiError(403, 'Missing Access'));
    expect((await ask()).content).toContain("Rok can't write here.");
    post.mockRejectedValue(new DiscordApiError(500, 'oops'));
    expect((await ask()).content).toContain('Try again in a moment.');
    expect((await ask({ guild_id: undefined })).content).toBe('Use this in a server channel.');
  });

  it("/status tells someone who hasn't played (or never signed in) so, only to them", async () => {
    const number = t.services.daily.questStatus('nobody', null).number;
    const res = (await send(command('status', '99'))).json();
    expect(res).toEqual({
      type: 4,
      data: { content: `📅 You haven't played Daily quest #${number} yet.`, components: [row], flags: 64 },
    });
  });

  it('/status shows your result, streak and the server, in your language', async () => {
    const number = await attempt('42', { status: 'won', playerMoves: 18, stars: 3, endedAt: Date.now() });
    // Someone who opened Rok in the server before: they count among its players.
    t.services.daily.boards.noteMember('g1', '42', Date.now());
    const res = (await send(command('status'))).json();
    expect(res).toMatchObject({ type: 4, data: { flags: 64, components: [row] } });
    expect(res.data.content).toBe(
      [
        `📅 Daily quest #${number}: you cleared it in 18 moves! ⭐⭐⭐`,
        '1 day streak 🔥',
        '-# In this server today: 1 played, 1 cleared it',
      ].join('\n'),
    );
    const tr = (await send(command('status', '42', { locale: 'tr' }))).json();
    expect(tr.data.content).toContain(`Günlük görev #${number}`);
    expect(tr.data.components[0].components[0].label).toBe('Şimdi oyna!');
  });

  it('/share posts a finished quest in the channel and adds the picture after', async () => {
    const number = await attempt('42', { status: 'won', playerMoves: 18, stars: 3, endedAt: Date.now() });
    const edit = vi.spyOn(t.discord, 'editFollowUp').mockResolvedValue({ id: 'm1' });
    const res = (await send(command('share'))).json();
    expect(res).toEqual({
      type: 4,
      data: {
        content: `📅 **Alice** cleared Daily quest #${number} in 18 moves ⭐⭐⭐\n-# 1 day streak 🔥`,
        components: [row],
        allowed_mentions: { parse: [] },
      },
    });
    await vi.waitFor(() => expect(edit).toHaveBeenCalled());
    expect(edit).toHaveBeenCalledWith(
      'tok-share',
      '@original',
      expect.objectContaining({ content: res.data.content, image: expect.objectContaining({ filename: 'recap.png' }) }),
    );
  });

  it('/share nudges, only to you, before the quest is done', async () => {
    const unplayed = (await send(command('share', '99'))).json();
    expect(unplayed).toMatchObject({ type: 4, data: { flags: 64, components: [row] } });
    expect(unplayed.data.content).toMatch(/^Play Daily quest #\d+ first/);
    await t.signIn('42', 'Alice').api.daily.start();
    const playing = (await send(command('share'))).json();
    expect(playing).toMatchObject({ type: 4, data: { flags: 64, components: [row] } });
    expect(playing.data.content).toMatch(/^Finish Daily quest #\d+ first/);
  });

  it('answers an unknown command with the fallback', async () => {
    expect((await send(command('wordle'))).json()).toEqual({
      type: 4,
      data: { content: 'Press Play now! to open Rok.', flags: 64 },
    });
  });
});

describe('interactions route', () => {
  it('is absent without DISCORD_PUBLIC_KEY', async () => {
    const plain = await buildApp(t.services);
    try {
      expect((await plain.inject({ method: 'POST', url: '/api/discord/interactions', payload: {} })).statusCode).toBe(404);
    } finally {
      await plain.close();
    }
  });
});

describe('launch intents', () => {
  it('expire after two minutes and are handed out once', () => {
    let now = 0;
    const intents = new LaunchIntents(() => now);
    intents.remember('1', '/daily');
    intents.remember('2', '/daily');
    now += LAUNCH_INTENT_TTL_MS - 1;
    expect(intents.take('1')).toBe('/daily');
    expect(intents.take('1')).toBeNull();
    now += 1;
    expect(intents.take('2')).toBeNull();
  });

  it('reads only in-app paths from button ids', () => {
    expect(parsePlayCustomId('rok:play:/daily')).toEqual({ path: '/daily' });
    expect(parsePlayCustomId('rok:play')).toEqual({ path: null });
    expect(parsePlayCustomId('rok:play:https://x.example')).toBeNull();
    expect(parsePlayCustomId('rok:play:/\\x.example')).toBeNull();
  });
});

describe('SeenInteractions', () => {
  it('remembers ids for 15 minutes', () => {
    let now = 0;
    const seen = new SeenInteractions(() => now);
    expect(seen.first('a')).toBe(true);
    expect(seen.first('a')).toBe(false);
    now += INTERACTION_DEDUPE_MS - 1;
    expect(seen.first('a')).toBe(false);
    now += 1;
    expect(seen.first('a')).toBe(true);
  });
});

describe('freshTimestamp', () => {
  it('allows five minutes either way', () => {
    const now = 1_800_000_000_000;
    expect(freshTimestamp('1800000300', now)).toBe(true);
    expect(freshTimestamp('1799999700', now)).toBe(true);
    expect(freshTimestamp('1800000301', now)).toBe(false);
    expect(freshTimestamp('1800000000.5', now)).toBe(false);
    expect(freshTimestamp(undefined, now)).toBe(false);
  });
});
