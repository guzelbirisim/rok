import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { FakeEngine } from '../../engine/testing';
import { i18nFor } from '../../i18n';
import { type DiscordApi, DiscordApiError } from '../../platform/discord';
import { FakeTime } from '../../sessions/testing';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { CARD_EDIT_GAP_MS, CARD_TOKEN_MS, cardContent, summaryContent, TOKEN_SWEEP_MS } from './cards';
import { recapSvg } from './recap';
import { EVAL_BUCKETS } from './schedule';
import { dailyCards, dailyChannelCards, dailySummaries } from './schema';
import { DailyService } from './service';

const en = i18nFor('en');

const DAY = 86_400_000;
/** Monday 7 December 2026, noon UTC: daily #7. */
const MONDAY_NOON = Date.UTC(2026, 11, 7, 12);
/** White to move mates with Ra8. */
const BACK_RANK = '6k1/1p3ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
const PLAY_NOW = [{ type: 1, components: [{ type: 2, style: 1, label: 'Play now!', custom_id: 'rok:play:/daily' }] }];

interface Call {
  method: string;
  path: string;
  payload: { content?: string; allowed_mentions?: unknown; components?: unknown; attachments?: unknown };
  file: string | null;
  auth: unknown;
}

let t: TestContext;
let time: FakeTime;
let app: FastifyInstance;
let privateKey: KeyObject;
let publicKeyHex: string;
let calls: Call[];
let reply: (call: Call) => unknown;

/** (Re)starts the daily service and the HTTP app on the same database, like a server restart. */
async function boot(): Promise<void> {
  await app?.close();
  const positions = EVAL_BUCKETS.map((b) => ({
    id: `p${b.bucket}`,
    fen: BACK_RANK,
    color: 'white' as const,
    eval: b.minCp,
    bucket: b.bucket,
  }));
  t.services.daily = new DailyService({ ...t.services, engine: new FakeEngine(), secret: 'test-secret', time, positions });
  app = await buildApp({ ...t.services, env: { ...t.services.env, DISCORD_PUBLIC_KEY: publicKeyHex } });
}

beforeEach(async () => {
  t = await createTestContext();
  time = new FakeTime();
  time.t = MONDAY_NOON;
  const pair = generateKeyPairSync('ed25519');
  privateKey = pair.privateKey;
  publicKeyHex = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
  calls = [];
  let posted = 0;
  reply = (call) => ({ id: call.method === 'POST' ? `m${++posted}` : 'edited' });
  // Typed as the real client: the fake's override takes no arguments.
  const discord: DiscordApi = t.discord;
  vi.spyOn(discord, 'request').mockImplementation((async (path: string, init: RequestInit = {}, auth: unknown = { bot: true }) => {
    const form = init.body as FormData;
    const file = form.get('files[0]') as File | null;
    const call = {
      method: init.method ?? 'GET',
      path,
      payload: JSON.parse(form.get('payload_json') as string),
      file: file?.name ?? null,
      auth,
    };
    calls.push(call);
    return reply(call);
  }) as DiscordApi['request']);
  await boot();
});

afterEach(async () => {
  await settle();
  await t.services.daily.quality.idle();
  t.services.daily.cards.stop();
  await app.close();
  t.close();
});

/** Waits for card renders and Discord calls in flight. */
const settle = () => t.services.daily.cards.idle();

let tokens = 0;

/**
 * `player` opens Rok from the App Launcher in a server channel (or a DM or group DM when `guildId` is
 * null), as Discord sends it: a signed APPLICATION_COMMAND for the Entry Point command. Resolves with
 * Discord's answer once the launch's follow-ups are done; `token` is the launch's interaction token.
 */
async function launch(player: TestUser, guildId: string | null, channelId: string, token = `tok-${++tokens}`, guildLocale?: string) {
  const user = { id: player.user.id, username: player.user.name, global_name: player.user.name };
  const body = {
    type: 2,
    token,
    data: { type: 4, name: 'launch' },
    channel_id: channelId,
    ...(guildId ? { guild_id: guildId, member: { user } } : { user }),
    ...(guildLocale ? { guild_locale: guildLocale } : {}),
  };
  const res = await send(body);
  // The follow-ups start once the answer is sent.
  await nextTurn();
  await settle();
  return res;
}

function send(body: object, signWith: KeyObject = privateKey) {
  const raw = JSON.stringify(body);
  const timestamp = '1765000000';
  const signature = sign(null, Buffer.from(timestamp + raw), signWith).toString('hex');
  return app.inject({
    method: 'POST',
    url: '/api/discord/interactions',
    headers: { 'content-type': 'application/json', 'x-signature-timestamp': timestamp, 'x-signature-ed25519': signature },
    payload: raw,
  });
}

/** Puts players in a Discord Activity in `channelId` of `guildId` (null: a DM or group DM). */
async function inChannel(guildId: string | null, channelId: string, ...players: TestUser[]) {
  t.discord.addInstance(
    `inst-${channelId}`,
    players.map((p) => p.user.id),
    { guildId, channelId },
  );
  for (const p of players) {
    const room = await t.services.rooms.resolve(p.user, { kind: 'discord', instanceId: `inst-${channelId}` });
    t.services.rooms.enter(room, p.user);
  }
}

async function win(p: TestUser) {
  const { number } = await p.api.daily.start();
  return p.api.daily.move({ number, uci: 'a1a8', ply: 0 });
}

async function giveUp(p: TestUser) {
  const { number } = await p.api.daily.start();
  return p.api.daily.resign({ number });
}

const cardRows = (communityId: string) =>
  t.services.db.select().from(dailyCards).where(eq(dailyCards.communityId, communityId)).orderBy(dailyCards.createdAt).all();
const summaries = () => calls.filter((c) => c.payload.content?.includes('results'));

describe("who's playing card", () => {
  it('answers a launch with LAUNCH_ACTIVITY, posts the card as its follow-up and keeps it up to date', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');

    expect((await launch(alice, 'g1', 'c1', 'tok-a')).json()).toEqual({ type: 12 });
    await settle();
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/webhooks/100/tok-a',
        file: 'recap.png',
        auth: null,
        payload: {
          content: "**alice** opened Rok. Today's Daily quest is waiting!",
          allowed_mentions: { parse: [], users: [] },
          components: PLAY_NOW,
          attachments: [{ id: 0, filename: 'recap.png' }],
        },
      },
    ]);
    expect(cardRows('g1')).toMatchObject([{ messageId: 'm1', day: 7, token: 'tok-a', expiresAt: MONDAY_NOON + CARD_TOKEN_MS }]);

    // Edits wait out the gap after the post; the last change lands.
    await inChannel('g1', 'c1', alice, bob);
    await alice.api.daily.start();
    await settle();
    expect(calls).toHaveLength(1);
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls[1]).toMatchObject({
      method: 'PATCH',
      path: '/webhooks/100/tok-a/messages/m1',
      file: 'recap.png',
      auth: null,
      payload: { content: '**alice** is playing the Daily quest', components: PLAY_NOW, attachments: [{ id: 0, filename: 'recap.png' }] },
    });

    await bob.api.daily.start();
    await alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 });
    await settle();
    expect(calls).toHaveLength(2);
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['POST', 'PATCH', 'PATCH']);
    expect(calls[2]!.payload.content).toBe('**alice** and 1 other are playing the Daily quest');

    // Another launch while the card is live: still one card.
    expect((await launch(bob, 'g1', 'c2', 'tok-b')).json()).toEqual({ type: 12 });
    await settle();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(cardRows('g1')).toHaveLength(1);
  });

  it("stops editing when the launch's token runs out, and the next launch posts a new card", async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await launch(alice, 'g1', 'c1', 'tok-a');
    await settle();
    await inChannel('g1', 'c1', alice, bob);

    // An edit just inside the window lands; one queued behind it would come too late.
    time.advance(CARD_TOKEN_MS - 5_000);
    await alice.api.daily.start();
    await settle();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /webhooks/100/tok-a', 'PATCH /webhooks/100/tok-a/messages/m1']);
    await alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    await bob.api.daily.start();
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls).toHaveLength(2);

    await launch(bob, 'g1', 'c1', 'tok-b');
    await settle();
    expect(calls[2]).toMatchObject({
      method: 'POST',
      path: '/webhooks/100/tok-b',
      payload: { content: '**bob** and 1 other are playing the Daily quest' },
    });
    expect(cardRows('g1')).toMatchObject([
      { messageId: 'm1', token: null },
      { messageId: 'm2', token: 'tok-b' },
    ]);
    await bob.api.daily.resign({ number: 7 });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls[3]).toMatchObject({ method: 'PATCH', path: '/webhooks/100/tok-b/messages/m2' });
  });

  it('wipes a token from the database within a sweep after its card stops being edited, and at start', async () => {
    const alice = t.signIn('111', 'alice');
    await launch(alice, 'g1', 'c1', 'tok-a');
    time.advance(CARD_TOKEN_MS - 1);
    expect(cardRows('g1')[0]?.token).toBe('tok-a');
    time.advance(TOKEN_SWEEP_MS + 1);
    expect(cardRows('g1')[0]?.token).toBeNull();

    // A token a stopped server left behind goes as soon as the next one starts.
    t.services.db
      .insert(dailyCards)
      .values({
        communityId: 'g2',
        messageId: 'old',
        day: 7,
        token: 'tok-old',
        expiresAt: time.now() - 1,
        leadUserId: '111',
        createdAt: 0,
        updatedAt: 0,
      })
      .run();
    t.services.daily.cards.stop();
    await boot();
    expect(cardRows('g2')[0]?.token).toBeNull();
  });

  it('finds the live card again after a restart', async () => {
    const alice = t.signIn('111', 'alice');
    await launch(alice, 'g1', 'c1', 'tok-a');
    await settle();
    await inChannel('g1', 'c1', alice);

    t.services.daily.cards.stop();
    await boot();
    await alice.api.daily.start();
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', path: '/webhooks/100/tok-a/messages/m1' });
    // A launch after the restart doesn't post a second card while this one is live.
    await launch(alice, 'g1', 'c1');
    await settle();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('writes the card in the language of the server, also after a restart', async () => {
    const alice = t.signIn('111', 'alice');
    await launch(alice, 'g1', 'c1', 'tok-a', 'tr');
    await settle();
    expect(calls[0]?.payload).toMatchObject({
      content: "**alice** Rok'u açtı. Bugünün Günlük görevi seni bekliyor!",
      components: [{ components: [{ label: 'Şimdi oyna!' }] }],
    });
    await inChannel('g1', 'c1', alice);

    t.services.daily.cards.stop();
    await boot();
    await alice.api.daily.start();
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', payload: { content: '**alice** Günlük görevi oynuyor' } });
  });

  it('lets the next launch post a new card once the card was deleted, and never fails a move over Discord', async () => {
    const alice = t.signIn('111', 'alice');
    await launch(alice, 'g1', 'c1', 'tok-a');
    await settle();
    await inChannel('g1', 'c1', alice);

    // Deleted in Discord: the edit answers 404 (null).
    reply = () => null;
    await alice.api.daily.start();
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(cardRows('g1')[0]?.token).toBeNull();

    reply = () => {
      throw new DiscordApiError(500, 'Discord is down');
    };
    await expect(alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 })).resolves.toMatchObject({ status: 'playing' });
    await launch(alice, 'g1', 'c1', 'tok-b');
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: 'POST', path: '/webhooks/100/tok-b' });

    reply = () => ({ id: 'm9' });
    await launch(alice, 'g1', 'c1', 'tok-c');
    await settle();
    expect(calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/webhooks/100/tok-c',
      payload: { content: '**alice** is playing the Daily quest' },
    });
    expect(cardRows('g1').at(-1)).toMatchObject({ messageId: 'm9', token: 'tok-c' });
  });

  it('keeps DMs and group DMs apart: each chat is its own community', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await launch(alice, null, 'dm1', 'tok-dm');
    await launch(bob, null, 'gdm1', 'tok-gdm');
    await settle();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /webhooks/100/tok-dm', 'POST /webhooks/100/tok-gdm']);

    await inChannel(null, 'dm1', alice);
    await inChannel(null, 'gdm1', bob);
    await win(bob);
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.slice(2)).toMatchObject([
      { method: 'PATCH', path: '/webhooks/100/tok-gdm/messages/m2', payload: { content: '**bob** played the Daily quest' } },
    ]);
    expect(t.services.daily.boards.recapData(7, 'gdm1', 'chat')).toMatchObject({ scope: 'chat', rows: [{ name: 'bob' }] });
  });

  it('does nothing for unsigned launches or players outside Discord', async () => {
    const alice = t.signIn('111', 'alice');
    const forged = { type: 2, token: 'tok-x', data: { type: 4 }, channel_id: 'c1', guild_id: 'g1', member: { user: { id: '111' } } };
    expect((await send(forged, generateKeyPairSync('ed25519').privateKey)).statusCode).toBe(401);
    await win(alice);
    await settle();
    expect(calls).toEqual([]);
  });

  it('names the player who opened Rok before those who played', () => {
    const player = (id: string, status: 'won' | 'playing') => ({ user: { id, name: `n${id}`, avatarUrl: '' }, status, stars: 3 as const });
    expect(cardContent(en, '9', 'Zed_', [player('1', 'won'), player('2', 'won')])).toBe(
      '**Zed\\_** opened Rok. **n1** and 1 other played the Daily quest',
    );
    expect(cardContent(en, '2', 'Bob', [player('1', 'won'), player('2', 'playing')])).toBe(
      '**n2** and 1 other are playing the Daily quest',
    );
    expect(cardContent(en, '9', '', [])).toBe("Today's Daily quest is waiting!");
  });
});

describe('next-day summary', () => {
  it('posts yesterday’s results with pings on the first launch of the day, once per community', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    const carol = t.signIn('333', 'carol');
    const dan = t.signIn('dev-dan', 'dan');
    const erin = t.signIn('555', 'erin');
    await inChannel('g1', 'c1', alice, bob, carol, dan);
    await inChannel('g2', 'c9', erin);

    // Day 7: alice wins. Day 8: alice and dan win, bob gives up, carol is still playing.
    await launch(alice, 'g1', 'c1');
    await win(alice);
    time.advance(DAY);
    await launch(alice, 'g1', 'c1');
    await win(alice);
    await win(dan);
    await giveUp(bob);
    await carol.api.daily.start();
    // erin plays in g2, where nobody launched Rok that day: no summary there.
    await win(erin);
    await settle();

    time.advance(DAY);
    // Day 8's last debounced edit was due inside its token's window.
    await settle();
    calls = [];
    await launch(bob, 'g1', 'c1', 'tok-9');
    await launch(erin, 'g2', 'c9', 'tok-g2');
    await settle();
    expect(summaries()).toEqual([
      {
        method: 'POST',
        path: '/webhooks/100/tok-9',
        file: 'recap.png',
        auth: null,
        payload: {
          content: [
            "Your server is on a 2 day streak! 🔥 Here are yesterday's results:",
            '⭐⭐⭐ <@111> **dan**',
            'Missed: <@222>',
            'Still playing: <@333>',
          ].join('\n'),
          allowed_mentions: { parse: [], users: ['111', '222', '333'] },
          components: PLAY_NOW,
          attachments: [{ id: 0, filename: 'recap.png' }],
        },
      },
    ]);
    // The summary comes first, then today's card in each community.
    expect(calls.map((c) => c.path)).toEqual(['/webhooks/100/tok-9', '/webhooks/100/tok-9', '/webhooks/100/tok-g2']);
    // Day 7's summary went out with the first launch on day 8.
    expect(t.services.db.select().from(dailySummaries).orderBy(dailySummaries.day).all()).toMatchObject([
      { communityId: 'g1', day: 7, messageId: expect.any(String) },
      { communityId: 'g1', day: 8, messageId: expect.any(String), postedAt: time.now() },
    ]);

    // Later launches that day, also after a restart, don't post it again.
    time.advance(CARD_TOKEN_MS);
    await launch(alice, 'g1', 'c1');
    await settle();
    t.services.daily.cards.stop();
    await boot();
    time.advance(CARD_TOKEN_MS);
    await launch(carol, 'g1', 'c1');
    await settle();
    expect(summaries()).toHaveLength(1);
  });

  it('gives the day back when the post fails, so the next launch tries again; DMs get a chat streak', async () => {
    const alice = t.signIn('111', 'alice');
    await inChannel(null, 'dm1', alice);
    await launch(alice, null, 'dm1');
    await win(alice);
    await settle();

    time.advance(DAY);
    reply = (call) => {
      if (call.payload.content?.includes('results')) throw new DiscordApiError(500, 'Discord is down');
      return { id: 'm5' };
    };
    await launch(alice, null, 'dm1');
    await settle();
    expect(t.services.db.select().from(dailySummaries).all()).toEqual([]);

    reply = () => ({ id: 'm6' });
    await launch(alice, null, 'dm1');
    await settle();
    expect(summaries().at(-1)).toMatchObject({ payload: { content: "Here are yesterday's results:\n⭐⭐⭐ <@111>" } });
    expect(t.services.db.select().from(dailySummaries).all()).toMatchObject([{ communityId: 'dm1', day: 7, messageId: 'm6' }]);
  });

  it('summarizes a server whose last card came from the old bot', async () => {
    const alice = t.signIn('111', 'alice');
    await inChannel('g1', 'c1', alice);
    await win(alice);
    t.services.db
      .insert(dailyChannelCards)
      .values({ day: 7, channelId: 'c1', guildId: 'g1', messageId: 'old', createdAt: 0, updatedAt: 0 })
      .run();
    time.advance(DAY);
    await launch(alice, 'g1', 'c1');
    await settle();
    expect(summaries()).toHaveLength(1);
  });

  it('opens without a streak below two days and groups every result', () => {
    const player = (id: string, status: 'won' | 'failed' | 'playing', stars: 0 | 1 | 2 | 3) => ({
      user: { id, name: `n${id}`, avatarUrl: '' },
      status,
      stars,
    });
    const { content, mentions } = summaryContent(en, 1, [
      player('1', 'won', 3),
      player('2', 'won', 2),
      player('3', 'won', 2),
      player('4', 'won', 1),
      player('5', 'failed', 0),
    ]);
    expect(content).toBe("Here are yesterday's results:\n⭐⭐⭐ <@1>\n⭐⭐ <@2> <@3>\n⭐ <@4>\nMissed: <@5>");
    expect(mentions).toEqual(['1', '2', '3', '4', '5']);
    expect(summaryContent(en, 3, [player('1', 'won', 3)], 'chat').content).toMatch(/^Your chat is on a 3 day streak!/);

    const crowd = Array.from({ length: 150 }, (_, i) => player(String(10_000_000_000_000_000n + BigInt(i)), 'won', 3));
    const big = summaryContent(en, 0, crowd);
    expect(big.content.length).toBeLessThanOrEqual(2000);
    expect(big.mentions.length).toBeLessThanOrEqual(100);
    expect(big.content).toMatch(/\nand \d+ more$/);
  });
});

describe('recap image', () => {
  it('shows players still playing with a tile per move, never the moves', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await inChannel('g1', 'c1', alice, bob);
    await win(alice);
    await bob.api.daily.start();
    await bob.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 });

    const data = t.services.daily.boards.recapData(7, 'g1');
    expect(data.rows).toMatchObject([
      { rank: 1, name: 'alice', status: 'won', stars: 3, playerMoves: 1 },
      { rank: null, name: 'bob', status: 'playing', stars: 0, playerMoves: 1, quality: null },
    ]);
    expect(data.more).toBe(0);
    const svg = recapSvg(data, en);
    expect(svg).toContain('>playing<');
    expect(svg).not.toContain('h2h3');
  });
});
