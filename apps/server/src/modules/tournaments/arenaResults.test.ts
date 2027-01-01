import { DEFAULT_LOCALE } from '@rok/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18nFor } from '../../i18n';
import { DiscordApiError } from '../../platform/discord';
import { createLiveTestContext, type LiveTestContext, type Player } from '../../sessions/testing';
import { resultsContent } from './arenaResults';
import { arenaChannels } from './schema';

let t: LiveTestContext;
let posts: { channel: string; content: string }[];
let closed: string | null;

beforeEach(async () => {
  t = await createLiveTestContext();
  posts = [];
  closed = null;
  vi.spyOn(t.base.discord, 'createMessage').mockImplementation(async (channel, message) => {
    if (channel === closed) throw new DiscordApiError(403, 'no access');
    posts.push({ channel, content: message.content ?? '' });
    return { id: 'm' };
  });
});
afterEach(() => t.close());

const toggle = (guild: string, channel: string) => t.services.arenaResults.toggle(guild, channel, 'en');

/** Two players meet in the Open Arena, the first to move as black resigns, and the hour runs out. */
async function playArena(): Promise<string> {
  const players: Player[] = [];
  for (const id of ['1', '2']) {
    const p = t.signIn(id, `user${id}`);
    await p.online();
    players.push(p);
  }
  const { id, startsAt } = t.services.hub.view('1').arena!;
  for (const p of players) await p.api.tournaments.join({ id });
  t.time.advance(startsAt! - t.time.now());
  const game = t.services.hub.view('1').sessionId!;
  const view = () => t.services.sessions.view(game, null);
  const seat = (i: number) => players.find((p) => p.id === view().seats[i]!.user!.id)!;
  await seat(0).api.sessions.command({ id: game, rev: view().rev, command: { type: 'move', uci: 'e2e4', ply: 0 } });
  await seat(1).api.sessions.command({ id: game, rev: view().rev, command: { type: 'move', uci: 'e7e5', ply: 1 } });
  await seat(1).api.sessions.command({ id: game, rev: view().rev, command: { type: 'resign' } });
  for (const p of players) await p.api.tournaments.withdraw({ id });
  t.time.advance(3_600_000 + 60_000);
  await t.services.arenaResults.idle();
  return id;
}

it('posts the results once in each channel that asked, and forgets a channel it may not write to', async () => {
  expect(await toggle('g1', 'c1')).toBe('on');
  expect(await toggle('g2', 'c2')).toBe('on');
  // The server moves it to another channel: one per server.
  expect(await toggle('g2', 'c3')).toBe('on');
  posts = [];
  closed = 'c3';
  await playArena();
  expect(posts.map((p) => p.channel)).toEqual(['c1']);
  expect(posts[0]!.content).toMatch(/🥇 \*\*user[12]\*\*, 2 points/);
  expect(posts[0]!.content).toContain('1 game, 2 players');
  closed = null;
  // c3 was forgotten, so this turns it on again; c1 goes off.
  expect(await toggle('g2', 'c3')).toBe('on');
  expect(await toggle('g1', 'c1')).toBe('off');
});

it('posts after a restart what the stop kept from going out, once, and not where it was asked for later', async () => {
  await toggle('g1', 'c1');
  await playArena();
  // As if the server stopped before it got to this channel.
  t.services.db.update(arenaChannels).set({ postedId: null }).run();
  await toggle('g2', 'c2');
  posts = [];
  for (let i = 0; i < 2; i++) {
    await t.restart();
    await t.services.arenaResults.idle();
  }
  expect(posts.map((p) => p.channel)).toEqual(['c1']);
});

it('says so when Rok cannot write in the channel', async () => {
  closed = 'c1';
  expect(await toggle('g1', 'c1')).toBe('forbidden');
  closed = null;
  expect(await toggle('g1', 'c1')).toBe('on');
});

it("adds the server's best player below the top three, and only then", () => {
  const row = (rank: number) => ({ rank, points: 10 - rank, user: { id: String(rank), name: `p${rank}`, avatarUrl: '' } });
  const summary = { players: 5, games: 9, rows: [1, 2, 3, 4, 5].map(row) };
  const i18n = i18nFor(DEFAULT_LOCALE);
  expect(resultsContent(i18n, summary, new Set(['5']))).toContain('🏠 Best from this server: **p5**, 5 points (place 5)');
  expect(resultsContent(i18n, summary, new Set(['2', '5']))).not.toContain('🏠');
  expect(resultsContent(i18n, summary, new Set())).not.toContain('🏠');
});
