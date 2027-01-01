import { MATCH_CONFIRM_MS, type MatchTime, type SearchView } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PRESENCE_GRACE_MS } from '../../platform/presence';
import { ABANDON_MS } from '../../sessions/service';
import { createLiveTestContext, type LiveTestContext, type Player } from '../../sessions/testing';
import { MISS_PAUSE_MS, rangeAfter, sharedRange, WIDEN_EVERY_MS } from './service';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});
afterEach(() => t.close());

/** A player with Rok open, in no room; `level` is where their rating starts. */
async function arrive(id: string, level?: 'new' | 'casual' | 'club' | 'strong') {
  const player = t.signIn(id, `user${id}`);
  if (level) await player.api.hub.setPrefs({ startLevel: level });
  const { leave } = await player.online();
  return { player, leave };
}
const search = (p: Player, ...times: MatchTime[]) => p.api.hub.search({ times: times.length ? times : ['5+0'] });
const hub = (p: Player) => t.services.hub.view(p.id);
const searchOf = (p: Player): SearchView | null => hub(p).search;
const ready = (p: Player) => p.api.hub.ready({ offerId: searchOf(p)!.offer!.id });
const outcomes = () => t.services.matchmaking.stats();

describe('finding an opponent', () => {
  it('pairs two strangers, starts once both are ready, and moves only the Everyone rating', async () => {
    const [a, b] = [(await arrive('1')).player, (await arrive('2')).player];
    await search(a, '5+0', '10+0');
    expect(searchOf(a)).toMatchObject({ offer: null, range: 100 });
    await search(b, '10+0');
    expect(searchOf(a)?.offer).toMatchObject({ time: '10+0', opponent: { id: '2' }, youReady: false, opponentRating: { rating: 800 } });

    await ready(a);
    expect(searchOf(b)?.offer).toMatchObject({ youReady: false, opponentReady: true });
    expect(hub(a).sessionId).toBeNull();
    await ready(b);
    expect([searchOf(a), searchOf(b)]).toEqual([null, null]);

    const id = hub(a).sessionId!;
    expect(hub(b).sessionId).toBe(id);
    const view = t.services.sessions.view(id, a.user);
    expect(view).toMatchObject({ roomId: null, config: { rated: true, timeControl: { initialMs: 600_000, incrementMs: 0 } } });
    const white = view.seats[0]!.user!.id === '1' ? a : b;
    const black = white === a ? b : a;
    for (const [ply, [who, uci]] of [[white, 'e2e4'] as const, [black, 'e7e5'] as const].entries())
      await who.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command: { type: 'move', uci, ply } });
    await black.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command: { type: 'resign' } });
    const rating = await a.api.rating.game({ id: t.services.sessions.view(id, null).gameIds[0]! });
    expect(rating).toMatchObject({ pool: 'rapid', server: null });
    expect(hub(a).sessionId).toBeNull();
    expect(outcomes()).toMatchObject({ searches: 2, played: 2, games: 1, abandoned: 0 });
  });

  it('takes the closest rating first and widens with the wait', async () => {
    const strong = (await arrive('1', 'strong')).player;
    const club = (await arrive('2', 'club')).player;
    const beginner = (await arrive('3', 'new')).player;
    await search(strong);
    await search(club);
    await search(beginner);
    expect([strong, club, beginner].map((p) => searchOf(p)?.offer)).toEqual([null, null, null]);
    // 400 apart: both ranges reach it after 30 s.
    t.time.advance(30_000);
    expect(searchOf(strong)?.offer?.opponent.id).toBe('2');
    expect(searchOf(beginner)).toMatchObject({ offer: null, range: 400 });
    expect([0, WIDEN_EVERY_MS, 90_000].map(rangeAfter)).toEqual([100, 150, Number.POSITIVE_INFINITY]);
  });

  it("doesn't hand a fresh search a mismatch because the other waited long", async () => {
    const strong = (await arrive('1', 'strong')).player;
    await search(strong);
    t.time.advance(95_000);
    const beginner = (await arrive('2', 'new')).player;
    await search(beginner);
    expect([strong, beginner].map((p) => searchOf(p)?.offer)).toEqual([null, null]);
    expect(sharedRange(95_000, 0)).toBe(550);
    expect(sharedRange(95_000, 90_000)).toBe(Number.POSITIVE_INFINITY);
  });

  it('only pairs people who share a clock', async () => {
    const [a, b] = [(await arrive('1')).player, (await arrive('2')).player];
    await search(a, '3+2');
    await search(b, '10+0');
    t.time.advance(120_000);
    expect(searchOf(a)?.offer).toBeNull();
    // Changing the clocks keeps the wait.
    const { since } = searchOf(b)!;
    await search(b, '3+2', '10+0');
    expect(searchOf(b)).toMatchObject({ since, offer: { time: '3+2' } });
  });

  it('sends whoever was ready back to searching when the other never answers, and pauses repeat no-shows', async () => {
    const [a, b] = [(await arrive('1')).player, (await arrive('2')).player];
    await search(a);
    const { since } = searchOf(a)!;
    for (let i = 0; i < 3; i++) {
      await search(b);
      await ready(a);
      t.time.advance(MATCH_CONFIRM_MS);
      expect(searchOf(b)).toBeNull();
      expect(searchOf(a)).toMatchObject({ since, offer: null });
    }
    await expect(search(b)).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    expect(hub(b).searchPausedUntil).toBe(t.time.now() + MISS_PAUSE_MS);
    t.time.advance(MISS_PAUSE_MS);
    await search(b);
    expect(searchOf(b)?.offer).not.toBeNull();
  });
});

it('counts closing Rok on an offer as turning it down', async () => {
  const a = (await arrive('1')).player;
  const b = t.signIn('2', 'user2');
  await search(a);
  for (let i = 0; i < 3; i++) {
    const { leave } = await b.online();
    await search(b);
    expect(searchOf(b)?.offer).not.toBeNull();
    await leave();
    t.time.advance(PRESENCE_GRACE_MS);
    expect(searchOf(a)).toMatchObject({ offer: null });
  }
  await b.online();
  await expect(search(b)).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
});

describe('a search ends', () => {
  it('when you leave, also with an offer up: the other keeps looking', async () => {
    const [a, b] = [(await arrive('1')).player, (await arrive('2')).player];
    await search(a);
    await search(b);
    const offerId = searchOf(a)!.offer!.id;
    await b.api.hub.stopSearch();
    expect(searchOf(b)).toBeNull();
    expect(searchOf(a)).toMatchObject({ offer: null });
    await expect(a.api.hub.ready({ offerId })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('when you disconnect, after a moment for a reload; nobody is offered someone who is gone', async () => {
    const a = await arrive('1');
    const b = (await arrive('2')).player;
    await search(a.player);
    await a.leave();
    await search(b);
    expect(searchOf(b)?.offer).toBeNull();
    expect(searchOf(a.player)).not.toBeNull();
    const back = await a.player.online();
    t.time.advance(WIDEN_EVERY_MS);
    expect(searchOf(b)?.offer?.opponent.id).toBe('1');
    await b.api.hub.stopSearch();
    await back.leave();
    t.time.advance(PRESENCE_GRACE_MS);
    expect(searchOf(a.player)).toBeNull();
  });

  it('when another game starts', async () => {
    const [a, b] = [(await arrive('1')).player, (await arrive('2')).player];
    await search(a, '3+2');
    const invite = await b.api.friends.invite({ to: '1', setup: { mode: 'standard', config: { timeControl: null, color: 'white' } } });
    await a.api.friends.accept({ id: invite.id });
    expect(searchOf(a)).toBeNull();
    await expect(search(a)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('when a maintainer closes matchmaking, or the server drains', async () => {
    const a = (await arrive('1')).player;
    const maintainer = t.signIn('99', 'boss');
    await search(a);
    await expect(a.api.maintain.setMatchmaking({ on: false })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await maintainer.api.maintain.setMatchmaking({ on: false });
    expect(hub(a)).toMatchObject({ search: null, matchmakingOn: false });
    await expect(search(a)).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    // It stays closed over a restart.
    await t.restart();
    expect(t.services.safety.matchmakingOn).toBe(false);
    await maintainer.api.maintain.setMatchmaking({ on: true });
    await a.online();
    await search(a);
    t.services.deploy.drain();
    expect(searchOf(a)).toBeNull();
  });
});

describe('keeping strangers safe', () => {
  it('never pairs people when one blocked the other, whichever way, also while searching', async () => {
    const [a, b] = [(await arrive('1')).player, (await arrive('2')).player];
    await a.api.safety.block({ userId: '2' });
    await search(a);
    await search(b);
    t.time.advance(120_000);
    expect(searchOf(a)?.offer).toBeNull();
    await a.api.hub.stopSearch();
    await a.api.safety.unblock({ userId: '2' });
    await search(a);
    await b.api.hub.stopSearch();
    await search(b);
    expect(searchOf(a)?.offer).not.toBeNull();
    await b.api.safety.block({ userId: '1' });
    expect([searchOf(a)?.offer, searchOf(b)?.offer]).toEqual([null, null]);
  });

  it('keeps suspended players out until it runs out', async () => {
    const a = (await arrive('1')).player;
    const maintainer = t.signIn('99', 'boss');
    await search(a);
    await maintainer.api.maintain.suspend({ userId: '1', days: 1, reason: 'engine' });
    expect(hub(a)).toMatchObject({ search: null, suspension: { reason: 'engine' } });
    await expect(search(a)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    t.time.advance(24 * 60 * 60_000);
    await search(a);
    expect(searchOf(a)).not.toBeNull();
  });

  it('counts games a player walked out of', async () => {
    const [a, b] = [await arrive('1'), await arrive('2')];
    await search(a.player);
    await search(b.player);
    await ready(a.player);
    await ready(b.player);
    const id = hub(a.player).sessionId!;
    const board = await a.player.watch(id);
    const other = await b.player.watch(id);
    const first = t.services.sessions.view(id, a.player.user).yourSeats[0] === 'white' ? a.player : b.player;
    const second = first === a.player ? b.player : a.player;
    for (const [ply, [who, uci]] of [[first, 'e2e4'] as const, [second, 'e7e5'] as const].entries())
      await who.api.sessions.command({ id, rev: t.services.sessions.view(id, null).rev, command: { type: 'move', uci, ply } });
    await other.close();
    t.time.advance(ABANDON_MS);
    await board.close();
    expect(outcomes()).toMatchObject({ games: 1, abandoned: 1 });
  });
});
