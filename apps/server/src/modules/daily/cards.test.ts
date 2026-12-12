import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { Resvg } from '@resvg/resvg-js';
import { START_FEN } from '@rok/rules';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app';
import { FakeEngine } from '../../engine/testing';
import { i18nFor } from '../../i18n';
import { type DiscordApi, DiscordApiError } from '../../platform/discord';
import { FakeTime } from '../../sessions/testing';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { gameName, reasonText } from '../interactions/feed';
import { CommunityPlays, type DayPlay } from '../interactions/plays';
import type { CommunityPlay } from '../interactions/schema';
import { gameCardSvg, podiumSvg } from './card-images';
import { CARD_EDIT_GAP_MS, CARD_TOKEN_MS, cardContent, drawnGame, summaryContent, TOKEN_SWEEP_MS } from './cards';
import { FONT_FILES, measureIn, recapSvg, textIn } from './recap';
import { EVAL_BUCKETS } from './schedule';
import { dailyCards, dailySummaries } from './schema';
import { DailyService } from './service';

const en = i18nFor('en');
const tr = i18nFor('tr');

const DAY = 86_400_000;
/** Monday 7 December 2026, noon UTC: daily #7. */
const MONDAY_NOON = Date.UTC(2026, 11, 7, 12);
/** White to move mates with Ra8. */
const BACK_RANK = '6k1/1p3ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
const PLAY_NOW = [{ type: 1, components: [{ type: 2, style: 1, label: 'Play now!', custom_id: 'rok:play' }] }];
const BLITZ = { timeControl: { initialMs: 180_000, incrementMs: 2_000 }, color: 'white' };

interface Call {
  method: string;
  path: string;
  payload: { content?: string; allowed_mentions?: unknown; components?: unknown; attachments?: unknown };
  file: string | null;
  auth: unknown;
}

let t: TestContext;
let time: FakeTime;
let plays: CommunityPlays;
let app: FastifyInstance;
let privateKey: KeyObject;
let publicKeyHex: string;
let calls: Call[];
/** Every call of the test, also those before a `calls = []`. */
let sent: Call[];
let reply: (call: Call) => unknown;

/** (Re)starts the community plays, the daily service and the HTTP app on the same database, like a server restart. */
async function boot(): Promise<void> {
  await app?.close();
  // The fake engine scores every position 0; matching it keeps the safety net out of these games.
  const positions = EVAL_BUCKETS.map((b) => ({ id: `p${b.bucket}`, fen: BACK_RANK, color: 'white' as const, eval: 0, bucket: b.bucket }));
  // On the fake clock, so plays fall on the cards' days; the services being replaced stop listening.
  plays.stop();
  t.services.daily.cards.stop();
  plays = new CommunityPlays({ ...t.services, time });
  t.services.daily = new DailyService({ ...t.services, plays, engine: new FakeEngine(), secret: 'test-secret', time, positions });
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
  sent = [];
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
    sent.push(call);
    return reply(call);
  }) as DiscordApi['request']);
  // Replaced by one on the fake clock in `boot`.
  plays = t.services.plays;
  await boot();
});

afterEach(async () => {
  await settle();
  // Mentions show as names; no post or edit ever notifies anyone.
  for (const call of sent) expect(call.payload.allowed_mentions).toEqual({ parse: [] });
  await t.services.daily.quality.idle();
  t.services.daily.cards.stop();
  plays.stop();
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

let interactionId = 1;

function send(body: object, signWith: KeyObject = privateKey) {
  const raw = JSON.stringify({ id: String(interactionId++), ...body });
  const timestamp = String(Math.floor(Date.now() / 1000));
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

let sessions = 0;

/** A game in server `guildId` ended: `winners` (one team) beat `losers`, or everyone drew. */
function finished(
  guildId: string,
  winners: TestUser[],
  losers: TestUser[],
  options: { draw?: boolean; mode?: string; tournament?: boolean } = {},
) {
  const seat = (team: string) => (p: TestUser, i: number) => ({ seatId: `${team}${i}`, team, user: p.user });
  t.services.events.emit('session.finished', {
    sessionId: `s${++sessions}`,
    mode: options.mode ?? 'standard',
    config: BLITZ,
    roomId: null,
    guildId,
    origin: options.tournament ? { kind: 'tournament', tournamentId: 't1' } : { kind: 'table' },
    seats: [...winners.map(seat('w')), ...losers.map(seat('l'))],
    result: options.draw ? { kind: 'draw', winners: [], reason: 'agreement' } : { kind: 'win', winners: ['w'], reason: 'resign' },
    gameIds: [],
    endedAt: time.now(),
  });
}

const cardRows = (communityId: string) =>
  t.services.db.select().from(dailyCards).where(eq(dailyCards.communityId, communityId)).orderBy(dailyCards.createdAt).all();
const summaries = () => calls.filter((c) => /^(📊|Here are yesterday's results:)/.test(c.payload.content ?? ''));
/** Discord's relative time of a play written down at `ms`. */
const stamp = (ms: number) => `<t:${Math.floor(ms / 1000)}:R>`;

/** alice and bob start a Classic game in g1's channel c1; returns its session id. */
function classicGame(alice: TestUser, bob: TestUser): string {
  return t.services.sessions.startMatch({
    mode: 'standard',
    config: BLITZ,
    players: [alice.user, bob.user],
    roomId: 'd:inst-c1',
    guildId: 'g1',
    origin: { kind: 'table' },
  });
}

describe('launch card', () => {
  it('answers a launch with LAUNCH_ACTIVITY, posts the card as its follow-up and keeps it up to date', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');

    expect((await launch(alice, 'g1', 'c1', 'tok-a')).json()).toEqual({ type: 12 });
    await settle();
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/webhooks/100/tok-a',
        file: null,
        auth: null,
        payload: {
          content: "**alice** opened Rok.\nNo games yet today. Come play!\n-# 📅 Today's Daily quest is waiting!",
          allowed_mentions: { parse: [] },
          components: PLAY_NOW,
          attachments: [],
        },
      },
    ]);
    expect(cardRows('g1')).toMatchObject([{ messageId: 'm1', day: 7, token: 'tok-a', expiresAt: MONDAY_NOON + CARD_TOKEN_MS }]);

    // Edits wait out the gap after the post; the last change lands.
    await inChannel('g1', 'c1', alice, bob);
    await alice.api.daily.start();
    const id = classicGame(alice, bob);
    await settle();
    expect(calls).toHaveLength(1);
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls[1]).toMatchObject({
      method: 'PATCH',
      path: '/webhooks/100/tok-a/messages/m1',
      file: null,
      payload: {
        content: [
          '**alice** opened Rok.',
          '🎮 **alice** and **bob** are playing · Classic 3+2',
          '-# 📅 **alice** is playing the Daily quest',
        ].join('\n'),
        components: PLAY_NOW,
      },
    });

    // bob resigns: the game moves from "playing" to the day's results, and its final position shows.
    const endedAt = time.now();
    await bob.api.sessions.command({ id, rev: 0, command: { type: 'resign' } });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['POST', 'PATCH', 'PATCH']);
    expect(calls[2]).toMatchObject({
      file: 'game.png',
      payload: {
        content: [
          '**alice** opened Rok.',
          `♟️ **alice** beat **bob** · by resignation · Classic 3+2 · ${stamp(endedAt)}`,
          '-# 📅 **alice** is playing the Daily quest',
        ].join('\n'),
        attachments: [{ id: 0, filename: 'game.png' }],
      },
    });

    // Another launch while the card is live: still one card.
    expect((await launch(bob, 'g1', 'c2', 'tok-b')).json()).toEqual({ type: 12 });
    await settle();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(cardRows('g1')).toHaveLength(1);
  });

  it("keeps the latest game's picture through text-only edits, and draws only Classic games", async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    let attachments = 0;
    // Discord answers posts and edits with the message, its picture included.
    reply = (call) => ({
      id: call.method === 'POST' ? 'm1' : 'edited',
      ...(call.file ? { attachments: [{ id: `att${++attachments}` }] } : {}),
    });
    await launch(alice, 'g1', 'c1', 'tok-a');
    await inChannel('g1', 'c1', alice, bob);
    const id = classicGame(alice, bob);
    await alice.api.sessions.command({ id, rev: 0, command: { type: 'resign' } });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls[1]).toMatchObject({ method: 'PATCH', file: 'game.png', payload: { attachments: [{ id: 0, filename: 'game.png' }] } });

    // Only the text changes: the edit lists the picture already there, so Discord keeps it.
    await alice.api.daily.start();
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls[2]).toMatchObject({ method: 'PATCH', file: null, payload: { attachments: [{ id: 'att1' }] } });
    expect(calls[2]!.payload.content).toContain('**alice** is playing the Daily quest');

    // A Bughouse game ends last: the card has no board to draw and goes back to text only.
    finished('g1', [alice], [bob], { mode: 'bughouse' });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls[3]).toMatchObject({ method: 'PATCH', file: null, payload: { attachments: [] } });

    // The next Classic game to end brings a new picture.
    const next = classicGame(alice, bob);
    await bob.api.sessions.command({ id: next, rev: 0, command: { type: 'resign' } });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls[4]).toMatchObject({ method: 'PATCH', file: 'game.png', payload: { attachments: [{ id: 0, filename: 'game.png' }] } });
    expect(calls).toHaveLength(5);
  });

  it('picks the latest non-tournament game, and only when it was played on a standard board', () => {
    const game = (mode: string, extra: Partial<Extract<CommunityPlay, { kind: 'game' }>> = {}): CommunityPlay => ({
      kind: 'game',
      mode,
      clock: null,
      tournament: false,
      result: 'win',
      winners: ['a'],
      others: ['b'],
      gameId: `g-${mode}`,
      ...extra,
    });
    expect(drawnGame([game('bughouse'), game('standard')])).toMatchObject({ gameId: 'g-standard' });
    expect(drawnGame([game('standard'), game('chaos')])).toBeNull();
    expect(drawnGame([game('standard'), game('fourplayer', { gameId: undefined })])).toBeNull();
    // Tournament games aren't on the card's lines, so the picture skips them too.
    expect(drawnGame([game('standard'), game('standard', { tournament: true, gameId: 'g-t' })])).toMatchObject({ gameId: 'g-standard' });
    // Older plays kept no game id.
    expect(drawnGame([game('standard', { gameId: undefined })])).toBeNull();
    expect(drawnGame([])).toBeNull();
  });

  it('tells finished games, draws, team games and tournaments newest first, and only in its own server', async () => {
    const [a, b, c, d] = ['1', '2', '3', '4'].map((id) => t.signIn(id, `p${id}`)) as [TestUser, TestUser, TestUser, TestUser];
    await launch(a, 'g1', 'c1', 'tok-a');
    finished('g1', [a], [b]);
    finished('g1', [], [c, d], { draw: true, mode: 'chaos' });
    t.services.events.emit('tournament.started', { tournamentId: 't1', communityId: 'g1', format: 'arena', name: 'Friday' });
    // Tournament games are told by the tournament's lines.
    finished('g1', [a], [c], { tournament: true });
    finished('g1', [a, b], [c, d], { mode: 'bughouse' });
    t.services.events.emit('tournament.finished', {
      tournamentId: 't1',
      communityId: 'g1',
      format: 'arena',
      name: 'Friday',
      winnerId: '1',
    });
    finished('g2', [c], [d]);
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.map((x) => x.method)).toEqual(['POST', 'PATCH']);
    const s = stamp(MONDAY_NOON);
    expect(calls[1]!.payload.content).toBe(
      [
        '**p1** opened Rok.',
        `🏆 **p1** won the arena **Friday** · ${s}`,
        `♟️ **p1** and **p2** beat **p3** and **p4** · by resignation · Bughouse 3+2 · ${s}`,
        `🏁 The arena **Friday** started · ${s}`,
        `🤝 **p3** and **p4** drew · by agreement · Chaos Duel 3+2 · ${s}`,
        `♟️ **p1** beat **p2** · by resignation · Classic 3+2 · ${s}`,
        "-# 📅 Today's Daily quest is waiting!",
      ].join('\n'),
    );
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
    finished('g1', [alice], [bob]);
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    await bob.api.daily.start();
    finished('g1', [bob], [alice]);
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls).toHaveLength(2);

    await launch(bob, 'g1', 'c1', 'tok-b');
    await settle();
    expect(calls[2]).toMatchObject({
      method: 'POST',
      path: '/webhooks/100/tok-b',
      payload: {
        content: [
          '**bob** opened Rok.',
          `♟️ **bob** beat **alice** · by resignation · Classic 3+2 · ${stamp(MONDAY_NOON + CARD_TOKEN_MS - 5_000 + CARD_EDIT_GAP_MS)}`,
          `♟️ **alice** beat **bob** · by resignation · Classic 3+2 · ${stamp(MONDAY_NOON + CARD_TOKEN_MS - 5_000)}`,
          '-# 📅 **bob** and 1 other are playing the Daily quest',
        ].join('\n'),
      },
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
    const bob = t.signIn('222', 'bob');
    await launch(alice, 'g1', 'c1', 'tok-a', 'tr');
    await settle();
    expect(calls[0]?.payload).toMatchObject({
      content: "**alice** Rok'u açtı.\nBugün henüz oyun yok. Gel oyna!\n-# 📅 Bugünün Günlük görevi seni bekliyor!",
      components: [{ components: [{ label: 'Şimdi oyna!' }] }],
    });
    await inChannel('g1', 'c1', alice);

    t.services.daily.cards.stop();
    await boot();
    await alice.api.daily.start();
    finished('g1', [alice], [bob]);
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.at(-1)).toMatchObject({
      method: 'PATCH',
      payload: {
        content: `♟️ **alice**, **bob** karşısında kazandı · terk ederek · Klasik 3+2 · ${stamp(MONDAY_NOON)}\n-# 📅 **alice** Günlük görevi oynuyor`,
      },
    });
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
      payload: { content: '**alice** opened Rok.\nNo games yet today. Come play!\n-# 📅 **alice** is playing the Daily quest' },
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
      {
        method: 'PATCH',
        path: '/webhooks/100/tok-gdm/messages/m2',
        payload: { content: '**bob** opened Rok.\nNo games yet today. Come play!\n-# 📅 **bob** played the Daily quest' },
      },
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

  it('stays within Discord limits on a busy day, and names the Daily player who played last', () => {
    const name = (id: string) => `**${'x'.repeat(30)}${id}**`;
    const plays: DayPlay[] = Array.from({ length: 40 }, (_, i) => ({
      kind: 'game',
      mode: 'bughouse',
      clock: null,
      tournament: false,
      result: 'win',
      winners: [`${i}a`, `${i}b`],
      others: [`${i}c`, `${i}d`],
      reason: 'checkmate',
      at: MONDAY_NOON,
    }));
    const live = Array.from({ length: 5 }, (_, i) => ({ mode: 'standard', clock: null, userIds: [`l${i}`, `m${i}`] }));
    const player = (id: string, status: 'won' | 'playing') => ({ user: { id, name: `n${id}`, avatarUrl: '' }, status, stars: 3 as const });
    const daily = [player('1', 'won'), player('2', 'playing')];
    const content = cardContent(en, { launcher: 'Zed_', live, plays, daily, dailyLeadId: '2' }, name);
    const lines = content.split('\n');
    expect(content.length).toBeLessThanOrEqual(2000);
    expect(lines[0]).toBe('**Zed\\_** opened Rok.');
    expect(lines.filter((l) => l.startsWith('🎮'))).toHaveLength(3);
    expect(lines).toContain('and 2 more games going on');
    // Newest first.
    expect(lines.find((l) => l.startsWith('♟️'))).toContain('39a');
    expect(lines.at(-2)).toMatch(/^and \d+ more today$/);
    expect(lines.at(-1)).toBe('-# 📅 **n2** and 1 other are playing the Daily quest');

    const turkish = cardContent(tr, { launcher: '', live: live.slice(0, 1), plays: [], daily: [], dailyLeadId: '' }, name);
    expect(turkish).toBe(`🎮 ${name('l0')} ve ${name('m0')} oynuyor · Klasik\n-# 📅 Bugünün Günlük görevi seni bekliyor!`);
  });
});

describe('next-day summary', () => {
  it("posts yesterday's play with mentions that ping nobody on the first launch of the day, once per community", async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    const carol = t.signIn('333', 'carol');
    const dan = t.signIn('dev-dan', 'dan');
    const erin = t.signIn('555', 'erin');
    await inChannel('g1', 'c1', alice, bob, carol, dan);
    await inChannel('g2', 'c9', erin);

    // Day 7: alice wins the Daily. Day 8: games, an arena, and the Daily for alice and dan.
    await launch(alice, 'g1', 'c1');
    await win(alice);
    time.advance(DAY);
    await launch(alice, 'g1', 'c1');
    finished('g1', [alice], [bob]);
    finished('g1', [dan], [carol]);
    finished('g1', [alice], [carol], { tournament: true });
    finished('g1', [], [bob, dan], { draw: true });
    t.services.events.emit('tournament.finished', {
      tournamentId: 't1',
      communityId: 'g1',
      format: 'arena',
      name: 'Friday',
      winnerId: '111',
    });
    await win(alice);
    await win(dan);
    await giveUp(bob);
    // erin only plays the Daily, in g2, where nobody launched Rok that day.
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
        file: 'podium.png',
        auth: null,
        payload: {
          content: [
            '📊 Yesterday in Rok: 4 games, 4 players',
            '🏆 Top winners: <@111> (2 wins), **dan** (1 win)',
            '🔥 Longest streak: <@111>, 2 wins in a row',
            '🏆 <@111> won the arena **Friday**',
            '-# 📅 Daily quest: 3 played · best: **alice** ⭐⭐⭐ · 2 day streak 🔥',
          ].join('\n'),
          allowed_mentions: { parse: [] },
          components: PLAY_NOW,
          attachments: [{ id: 0, filename: 'podium.png' }],
        },
      },
      {
        method: 'POST',
        path: '/webhooks/100/tok-g2',
        file: 'recap.png',
        auth: null,
        payload: {
          content: "Here are yesterday's results:\n-# 📅 Daily quest: 1 played · best: **erin** ⭐⭐⭐",
          allowed_mentions: { parse: [] },
          components: PLAY_NOW,
          attachments: [{ id: 0, filename: 'recap.png' }],
        },
      },
    ]);
    // The summary comes first, then today's card in each community.
    expect(calls.map((c) => c.path)).toEqual([
      '/webhooks/100/tok-9',
      '/webhooks/100/tok-9',
      '/webhooks/100/tok-g2',
      '/webhooks/100/tok-g2',
    ]);
    // Day 7's summary went out with the first launch on day 8.
    expect(t.services.db.select().from(dailySummaries).orderBy(dailySummaries.day, dailySummaries.communityId).all()).toMatchObject([
      { communityId: 'g1', day: 7, messageId: expect.any(String) },
      { communityId: 'g1', day: 8, messageId: expect.any(String), postedAt: time.now() },
      { communityId: 'g2', day: 8, messageId: expect.any(String) },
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
    expect(summaries()).toHaveLength(2);
  });

  it('gives the day back when the post fails, so the next launch tries again', async () => {
    const alice = t.signIn('111', 'alice');
    await inChannel(null, 'dm1', alice);
    await launch(alice, null, 'dm1');
    await win(alice);
    await settle();

    time.advance(DAY);
    reply = (call) => {
      if (call.payload.content?.startsWith("Here are yesterday's results:")) throw new DiscordApiError(500, 'Discord is down');
      return { id: 'm5' };
    };
    await launch(alice, null, 'dm1');
    await settle();
    expect(t.services.db.select().from(dailySummaries).all()).toEqual([]);

    reply = () => ({ id: 'm6' });
    await launch(alice, null, 'dm1');
    await settle();
    expect(summaries().at(-1)).toMatchObject({
      payload: { content: "Here are yesterday's results:\n-# 📅 Daily quest: 1 played · best: **alice** ⭐⭐⭐" },
    });
    expect(t.services.db.select().from(dailySummaries).all()).toMatchObject([{ communityId: 'dm1', day: 7, messageId: 'm6' }]);
  });

  it('sends no picture for a day of draws only, and the podium in Turkish when someone won', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await launch(alice, 'g1', 'c1');
    finished('g1', [], [alice, bob], { draw: true });
    time.advance(DAY);
    await launch(alice, 'g1', 'c1', 'tok-2', 'tr');
    finished('g1', [bob], [alice]);
    time.advance(DAY);
    await launch(alice, 'g1', 'c1', 'tok-3', 'tr');
    expect(
      summaries().map((c) => ({ path: c.path, file: c.file, attachments: c.payload.attachments, content: c.payload.content })),
    ).toEqual([
      { path: '/webhooks/100/tok-2', file: null, attachments: [], content: "📊 Dün Rok'ta: 1 oyun, 2 oyuncu" },
      {
        path: '/webhooks/100/tok-3',
        file: 'podium.png',
        attachments: [{ id: 0, filename: 'podium.png' }],
        content: "📊 Dün Rok'ta: 1 oyun, 2 oyuncu\n🏆 En çok kazananlar: <@222> (1 galibiyet)",
      },
    ]);
  });

  it('posts nothing for a day nobody played', async () => {
    const alice = t.signIn('111', 'alice');
    await launch(alice, 'g1', 'c1');
    time.advance(DAY);
    calls = [];
    await launch(alice, 'g1', 'c1');
    expect(calls).toHaveLength(1);
    expect(summaries()).toEqual([]);
  });

  it('posts nothing for a day of only given-up Daily quests', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await inChannel('g1', 'c1', alice, bob);
    await launch(alice, 'g1', 'c1');
    await giveUp(alice);
    await giveUp(bob);
    await settle();
    time.advance(DAY);
    calls = [];
    await launch(alice, 'g1', 'c1', 'tok-2');
    await settle();
    expect(summaries()).toEqual([]);
    expect(t.services.db.select().from(dailySummaries).all()).toEqual([]);
  });

  it('adds the Daily quest recap to a day of draws when someone cleared the quest', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await inChannel('g1', 'c1', alice, bob);
    await launch(alice, 'g1', 'c1');
    finished('g1', [], [alice, bob], { draw: true });
    await win(alice);
    await giveUp(bob);
    await settle();
    time.advance(DAY);
    await launch(alice, 'g1', 'c1', 'tok-2');
    await settle();
    expect(summaries().map((c) => ({ file: c.file, content: c.payload.content }))).toEqual([
      {
        file: 'recap.png',
        content: '📊 Yesterday in Rok: 1 game, 2 players\n-# 📅 Daily quest: 2 played · best: **alice** ⭐⭐⭐',
      },
    ]);
  });

  it('reads in Turkish, and stays within Discord limits', () => {
    const game = (winner: string, loser: string): CommunityPlay => ({
      kind: 'game',
      mode: 'standard',
      clock: null,
      tournament: false,
      result: 'win',
      winners: [winner],
      others: [loser],
    });
    const nameOf = (id: string) => `n${id}`;
    const turkish = summaryContent(tr, { plays: [game('1', '2'), game('1', 'dev-3')], daily: [], streakDays: 0 }, nameOf);
    expect(turkish).toBe(
      ["📊 Dün Rok'ta: 2 oyun, 3 oyuncu", '🏆 En çok kazananlar: <@1> (2 galibiyet)', '🔥 En uzun seri: <@1>, üst üste 2 galibiyet'].join(
        '\n',
      ),
    );

    const tournaments: CommunityPlay[] = Array.from({ length: 50 }, (_, i) => ({
      kind: 'tournament',
      event: 'finished',
      format: 'arena',
      name: 'x'.repeat(40),
      winnerId: String(1000 + i),
    }));
    const big = summaryContent(en, { plays: tournaments, daily: [], streakDays: 0 }, nameOf);
    expect(big.length).toBeLessThanOrEqual(2000);
    expect(big).toMatch(/\nand 47 more tournaments$/);
  });
});

describe('recap image', () => {
  it('fits names to the room they have, as the font draws them', () => {
    // A long name ran into the stars when names were cut by character count (Bungee is wider than that guessed).
    const drawnWidth = (locale: string, body: string, size: number) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="60">${textIn(locale)(0, 40, size, '#fff', body)}</svg>`;
      const box = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'Bungee' } }).getBBox();
      return box ? box.x + box.width : 0;
    };
    for (const [locale, name] of [
      ['en', 'unitythemaker'],
      ['en', 'WWWWWWWWWWWWWWWWWWWW'],
      ['en', 'kimulenbu the magnificent'],
      ['tr', 'şişli gökhan ışıkçıoğlu'],
    ] as const) {
      const fitted = measureIn(locale).fit(name, 13, 134);
      expect(drawnWidth(locale, fitted, 13), `${locale} ${fitted}`).toBeLessThanOrEqual(134);
    }
    expect(measureIn('en').fit('unitythemaker', 13, 134)).toBe('unitythemaker');
    expect(measureIn('en').fit('WWWWWWWWWWWWWWWWWWWW', 13, 134)).toMatch(/^W+…$/);
  });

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
    expect(svg).toContain('>PLAYING<');
    expect(svg).not.toContain('H2H3');
    // Bungee draws "i" as "I": Turkish text is uppercased by Turkish rules first.
    expect(recapSvg(data, tr)).toContain('>OYNUYOR<');
  });

  it('uppercases card picture text by the channel language, keeping the Turkish dotted İ', () => {
    const game = {
      game: gameName(tr, 'standard', { initialMs: 60_000, incrementMs: 0 }),
      white: 'Ece',
      black: 'Gökhan',
      winner: 'black' as const,
      how: reasonText(tr, 'checkmate'),
      initialFen: START_FEN,
      moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
    };
    const latest = gameCardSvg(game, tr);
    expect(latest).toContain('>SON OYUN · KLASİK 1+0<');
    expect(latest).toContain('>KAZANDI<');
    const podium = {
      day: 7,
      games: 2,
      players: 3,
      places: [{ name: 'alice', wins: 2, rank: 1 }],
      streak: { name: 'alice', wins: 2 },
      champion: { name: 'alice', tournament: 'Cuma', format: 'roundRobin' as const },
    };
    const turkish = podiumSvg(podium, tr);
    expect(turkish).toContain('>2 GALİBİYET<');
    expect(turkish).toContain('>ROUND ROBİN ŞAMPİYONU<');
    expect(podiumSvg(podium, en)).toContain('>2 WINS<');
    expect(gameCardSvg(game, en)).toContain('>WON<');
  });
});
