import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEngine } from '../../engine/testing';
import { type DiscordApi, DiscordApiError } from '../../platform/discord';
import { FakeTime } from '../../sessions/testing';
import { createTestContext, type TestContext, type TestUser } from '../../testing';
import { CARD_EDIT_GAP_MS, summaryContent } from './cards';
import { recapSvg } from './recap';
import { EVAL_BUCKETS } from './schedule';
import { dailyChannelCards } from './schema';
import { DailyService } from './service';

const DAY = 86_400_000;
/** Monday 7 December 2026, noon UTC: daily #7. */
const MONDAY_NOON = Date.UTC(2026, 11, 7, 12);
/** White to move mates with Ra8. */
const BACK_RANK = '6k1/1p3ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';

interface Call {
  method: string;
  path: string;
  payload: { content?: string; allowed_mentions?: unknown; components?: unknown };
  file: string | null;
}

let t: TestContext;
let time: FakeTime;
let calls: Call[];
let reply: (call: Call) => unknown;

function useDaily(): DailyService {
  const positions = EVAL_BUCKETS.map((b) => ({
    id: `p${b.bucket}`,
    fen: BACK_RANK,
    color: 'white' as const,
    eval: b.minCp,
    bucket: b.bucket,
  }));
  t.services.daily = new DailyService({
    ...t.services,
    engine: new FakeEngine(),
    secret: 'test-secret',
    publicUrl: 'http://localhost:3000',
    interactions: true,
    time,
    positions,
  });
  return t.services.daily;
}

beforeEach(async () => {
  t = await createTestContext();
  time = new FakeTime();
  time.t = MONDAY_NOON;
  calls = [];
  let posted = 0;
  reply = (call) => (call.method === 'POST' ? { id: `m${++posted}` } : { id: 'edited' });
  // Typed as the real client: the fake's override takes no arguments.
  const discord: DiscordApi = t.discord;
  vi.spyOn(discord, 'request').mockImplementation((async (path: string, init: RequestInit = {}) => {
    const form = init.body as FormData;
    const file = form.get('files[0]') as File | null;
    const call = { method: init.method ?? 'GET', path, payload: JSON.parse(form.get('payload_json') as string), file: file?.name ?? null };
    calls.push(call);
    return reply(call);
  }) as DiscordApi['request']);
  useDaily();
});

afterEach(async () => {
  await settle();
  await t.services.daily.quality.idle();
  t.services.daily.cards.stop();
  t.close();
});

/** Waits for card renders and Discord calls in flight. */
const settle = () => t.services.daily.cards.idle();

/** Puts players in a Discord voice channel of `guildId`. */
async function inChannel(guildId: string, channelId: string, ...players: TestUser[]) {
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

const cardRow = (day: number) => t.services.db.select().from(dailyChannelCards).where(eq(dailyChannelCards.day, day)).all();

describe("who's playing card", () => {
  it('posts one card per server per day and edits it at most every 15 s, the last change landing', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await inChannel('g1', 'c1', alice, bob);

    await alice.api.daily.start();
    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      method: 'POST',
      path: '/channels/c1/messages',
      file: 'recap.png',
      payload: {
        content: '**alice** is playing the Daily quest',
        allowed_mentions: { parse: [] },
        components: [{ type: 1, components: [{ type: 2, style: 1, label: 'Play now!', custom_id: 'rok:play:/daily' }] }],
      },
    });
    expect(cardRow(7)).toMatchObject([{ channelId: 'c1', guildId: 'g1', messageId: 'm1', summaryPostedAt: null }]);

    await bob.api.daily.start();
    await alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 });
    await settle();
    expect(calls).toHaveLength(1);

    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({
      method: 'PATCH',
      path: '/channels/c1/messages/m1',
      file: 'recap.png',
      payload: { content: '**alice** and 1 other are playing the Daily quest' },
    });

    await bob.api.daily.resign({ number: 7 });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.map((c) => c.method)).toEqual(['POST', 'PATCH', 'PATCH']);
    expect(calls[2]!.payload.content).toBe('**bob** and 1 other are playing the Daily quest');

    // A new day gets its own card.
    time.advance(DAY);
    await win(bob);
    await settle();
    expect(calls[3]).toMatchObject({
      method: 'POST',
      path: '/channels/c1/messages',
      payload: { content: '**bob** is playing the Daily quest' },
    });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls[4]).toMatchObject({
      method: 'PATCH',
      path: '/channels/c1/messages/m2',
      payload: { content: '**bob** played the Daily quest' },
    });
  });

  it('posts a new card after the old one was deleted, and stops for the day without access', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await inChannel('g1', 'c1', alice, bob);
    await alice.api.daily.start();
    await settle();

    // Deleted in Discord: the edit answers 404 (null).
    reply = () => null;
    await alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(cardRow(7)[0]?.messageId).toBeNull();

    reply = () => ({ id: 'm2' });
    await bob.api.daily.start();
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.slice(-1)[0]).toMatchObject({ method: 'POST', path: '/channels/c1/messages' });
    expect(cardRow(7)[0]?.messageId).toBe('m2');

    // Discord failing never fails a move.
    reply = () => {
      throw new DiscordApiError(500, 'Discord is down');
    };
    await expect(bob.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 })).resolves.toMatchObject({ status: 'playing' });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();

    // The bot lost access: nothing more in that channel today.
    reply = () => {
      throw new DiscordApiError(403, 'Missing Access');
    };
    await alice.api.daily.resign({ number: 7 });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    const before = calls.length;
    await bob.api.daily.resign({ number: 7 });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls).toHaveLength(before);
  });

  it('leaves players outside Discord channels alone', async () => {
    const alice = t.signIn('111', 'alice');
    await win(alice);
    await settle();
    expect(calls).toEqual([]);
  });

  it('keeps one card per server: plays from its other channels update the card where the day started', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    const carol = t.signIn('333', 'carol');
    await inChannel('g1', 'c1', alice);
    await inChannel('g1', 'c2', bob, carol);

    await alice.api.daily.start();
    await settle();
    await bob.api.daily.start();
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /channels/c1/messages', 'PATCH /channels/c1/messages/m1']);
    expect(calls[1]!.payload.content).toBe('**bob** and 1 other are playing the Daily quest');
    expect(cardRow(7)).toMatchObject([{ channelId: 'c1', guildId: 'g1', messageId: 'm1' }]);

    // After a restart the server's card is found where it is.
    t.services.daily.cards.stop();
    useDaily();
    await carol.api.daily.start();
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', path: '/channels/c1/messages/m1' });
    expect(cardRow(7)).toHaveLength(1);
    // The database holds one card per server and day.
    const second = { day: 7, channelId: 'c2', guildId: 'g1', createdAt: 0, updatedAt: 0 };
    expect(() => t.services.db.insert(dailyChannelCards).values(second).run()).toThrow();
  });

  it("moves the server's card to another channel when the bot can't post where the day started", async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    await inChannel('g1', 'c1', alice);
    await inChannel('g1', 'c2', bob);
    reply = (call) => {
      if (call.path.startsWith('/channels/c1/')) throw new DiscordApiError(403, 'Missing Access');
      return { id: 'm1' };
    };

    await alice.api.daily.start();
    await settle();
    await bob.api.daily.start();
    await settle();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /channels/c1/messages', 'POST /channels/c2/messages']);
    expect(cardRow(7)).toMatchObject([{ channelId: 'c2', messageId: 'm1' }]);

    // alice plays on in c1: the card in c2 shows it.
    await alice.api.daily.move({ number: 7, uci: 'h2h3', ply: 0 });
    time.advance(CARD_EDIT_GAP_MS);
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', path: '/channels/c2/messages/m1' });
  });
});

describe('next-day summary', () => {
  it('pings yesterday’s players grouped by result, once, with the server streak', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    const carol = t.signIn('333', 'carol');
    const dan = t.signIn('dev-dan', 'dan');
    await inChannel('g1', 'c1', alice, bob, carol, dan);

    // Day 7: alice wins. Day 8: alice and dan win, bob gives up, carol is still playing.
    await win(alice);
    time.advance(DAY);
    await win(alice);
    await win(dan);
    await giveUp(bob);
    await carol.api.daily.start();
    await settle();

    time.advance(DAY);
    const cards = t.services.daily.cards;
    cards.startSummaries();
    await settle();
    const summaries = calls.filter((c) => c.payload.content?.includes('results'));
    // Day 7 is older than yesterday by now: skipped.
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      method: 'POST',
      path: '/channels/c1/messages',
      file: 'recap.png',
      payload: {
        content: [
          "Your server is on a 2 day streak! 🔥 Here are yesterday's results:",
          '⭐⭐⭐ <@111> **dan**',
          'Missed: <@222>',
          'Still playing: <@333>',
        ].join('\n'),
        allowed_mentions: { parse: [], users: ['111', '222', '333'] },
        components: [{ type: 1, components: [{ custom_id: 'rok:play:/daily' }] }],
      },
    });
    expect(cardRow(8)[0]?.summaryPostedAt).toBe(time.now());
    expect(cardRow(7)[0]?.summaryPostedAt).toBeNull();

    // Every minute it looks again, and after a restart too, but posts only once.
    time.advance(60_000);
    await settle();
    cards.stop();
    useDaily().cards.startSummaries();
    await settle();
    expect(calls.filter((c) => c.payload.content?.includes('results'))).toHaveLength(1);
  });

  it('posts once per server in the card’s channel, pinging each player once, whichever channel they played in', async () => {
    const alice = t.signIn('111', 'alice');
    const bob = t.signIn('222', 'bob');
    const dan = t.signIn('444', 'dan');
    await inChannel('g1', 'c1', alice);
    await inChannel('g1', 'c2', bob);
    await inChannel('g2', 'c9', dan);
    await win(alice);
    await giveUp(bob);
    await win(dan);
    await settle();

    time.advance(DAY);
    t.services.daily.cards.startSummaries();
    await settle();
    const summaries = calls.filter((c) => c.payload.content?.includes('results'));
    expect(summaries.map((c) => [c.path, c.payload.allowed_mentions]).sort()).toEqual([
      ['/channels/c1/messages', { parse: [], users: ['111', '222'] }],
      ['/channels/c9/messages', { parse: [], users: ['444'] }],
    ]);
    expect(cardRow(7).map((r) => r.summaryPostedAt)).toEqual([time.now(), time.now()]);
  });

  it('opens without a streak below two days and groups every result', () => {
    const player = (id: string, status: 'won' | 'failed' | 'playing', stars: 0 | 1 | 2 | 3) => ({
      user: { id, name: `n${id}`, avatarUrl: '' },
      status,
      stars,
    });
    const { content, mentions } = summaryContent(1, [
      player('1', 'won', 3),
      player('2', 'won', 2),
      player('3', 'won', 2),
      player('4', 'won', 1),
      player('5', 'failed', 0),
    ]);
    expect(content).toBe("Here are yesterday's results:\n⭐⭐⭐ <@1>\n⭐⭐ <@2> <@3>\n⭐ <@4>\nMissed: <@5>");
    expect(mentions).toEqual(['1', '2', '3', '4', '5']);

    const crowd = Array.from({ length: 150 }, (_, i) => player(String(10_000_000_000_000_000n + BigInt(i)), 'won', 3));
    const big = summaryContent(0, crowd);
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
    const svg = recapSvg(data);
    expect(svg).toContain('>playing<');
    expect(svg).not.toContain('h2h3');
  });
});

describe('posted recap', () => {
  it('gets the Play now! button when the server answers interactions', async () => {
    const alice = t.signIn('111', 'alice');
    await inChannel('g1', 'c1', alice);
    await win(alice);
    await settle();
    await alice.api.daily.postRecap({ number: 7, room: { kind: 'discord', instanceId: 'inst-c1' } });
    expect(calls.at(-1)).toMatchObject({
      method: 'POST',
      path: '/channels/c1/messages',
      payload: { components: [{ type: 1, components: [{ type: 2, style: 1, label: 'Play now!', custom_id: 'rok:play:/daily' }] }] },
    });
  });
});
