import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { discordCommunities } from '../../db/schema';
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

  it('launches the Activity from the entry point command', async () => {
    expect((await send({ type: 2, data: { type: 4, name: 'launch' }, user: { id: '7' } })).json()).toEqual({ type: 12 });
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
