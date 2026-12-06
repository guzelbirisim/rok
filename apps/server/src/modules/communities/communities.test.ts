import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '../../db/client';
import { communityPlays, dailyGuildMembers, discordCommunities, gameSessions, games, tournaments } from '../../db/schema';
import { createTestDb } from '../../db/testing';
import { DiscordApi, DiscordApiError, type DiscordGuild } from '../../platform/discord';
import { FakeTime } from '../../sessions/testing';
import { FakeDiscordApi, testEnv } from '../../testing';
import { CommunitiesService, REFRESH_MS } from './service';

const HOUR = 3600_000;

let database: Database | null = null;

afterEach(() => {
  database?.sqlite.close();
  database = null;
  vi.unstubAllGlobals();
});

async function setup() {
  database = await createTestDb();
  const time = new FakeTime();
  const discord = new FakeDiscordApi();
  const lookups = vi.spyOn(discord, 'getGuild');
  const communities = new CommunitiesService({ db: database.db, discord, time, lookupGapMs: 0 });
  const row = (id: string) =>
    database?.db
      .select()
      .from(discordCommunities)
      .all()
      .find((r) => r.id === id);
  return { db: database.db, time, discord, lookups, communities, row };
}

const guild = (name: string, extra: Partial<DiscordGuild> = {}): DiscordGuild => ({
  id: 'g1',
  name,
  icon: 'abc',
  approximate_member_count: 120,
  approximate_presence_count: 30,
  ...extra,
});

describe('communities', () => {
  it('looks a server up at most once a day, on use, and keeps its last name once Discord stops showing it', async () => {
    const { time, discord, lookups, communities, row } = await setup();
    discord.guilds.set('g1', guild('Chess Club', { preferred_locale: 'tr' }));
    const firstLookup = time.t;

    communities.seenRoom({ guildId: 'g1', channelId: 'c1' });
    await communities.idle();
    expect(row('g1')).toMatchObject({
      kind: 'guild',
      name: 'Chess Club',
      nameSource: 'bot',
      icon: 'abc',
      memberCount: 120,
      presenceCount: 30,
      locale: 'tr',
      firstSeenAt: time.t,
      lastSeenAt: time.t,
      checkedAt: time.t,
      refreshedAt: time.t,
    });

    // Used again within the day: last seen moves, no new lookup.
    time.t += 2 * HOUR;
    communities.seenRoom({ guildId: 'g1', channelId: 'c1' });
    await communities.idle();
    expect(lookups).toHaveBeenCalledTimes(1);
    expect(row('g1')?.lastSeenAt).toBe(time.t);

    // A day later the bot is gone and the server isn't public: the last name stays.
    discord.guilds.delete('g1');
    time.t += REFRESH_MS;
    communities.seenRoom({ guildId: 'g1', channelId: 'c1' });
    await communities.idle();
    expect(lookups).toHaveBeenCalledTimes(2);
    expect(row('g1')).toMatchObject({ name: 'Chess Club', nameSource: 'bot', checkedAt: time.t, refreshedAt: firstLookup });

    // Another day: a discoverable server's preview gives the name and counts without the bot.
    discord.previews.set('g1', guild('Chess Club 2', { approximate_member_count: 150 }));
    time.t += REFRESH_MS;
    communities.seenRoom({ guildId: 'g1', channelId: 'c1' });
    await communities.idle();
    expect(row('g1')).toMatchObject({ name: 'Chess Club 2', nameSource: 'preview', memberCount: 150, locale: 'tr' });
    expect(communities.counts()).toEqual([{ kind: 'guild', nameSource: 'preview', n: 1 }]);
  });

  it('retries a failed lookup an hour later, not on every launch', async () => {
    const { time, lookups, communities, row } = await setup();
    lookups.mockRejectedValueOnce(new DiscordApiError(500, 'down'));
    communities.seen({ id: 'g1', kind: 'guild', locale: 'en-US' });
    await communities.idle();
    expect(row('g1')?.checkedAt).toBeNull();

    communities.seen({ id: 'g1', kind: 'guild', locale: 'en-US' });
    await communities.idle();
    expect(lookups).toHaveBeenCalledTimes(1);

    time.t += HOUR;
    communities.seen({ id: 'g1', kind: 'guild', locale: 'en-US' });
    await communities.idle();
    expect(lookups).toHaveBeenCalledTimes(2);
    expect(row('g1')?.checkedAt).toBe(time.t);
  });

  it('keeps a specific kind, lets `private` only replace `unknown`, and never stores details of a DM', async () => {
    const { db, lookups, communities, row } = await setup();
    // An Activity in a DM or group DM only says "private channel"; the launch interaction says which.
    communities.seenRoom({ guildId: null, channelId: 'gdm1' });
    communities.seen({ id: 'gdm1', kind: 'group_dm', name: 'Friday', memberCount: 4 });
    communities.seenRoom({ guildId: null, channelId: 'gdm1' });
    expect(row('gdm1')).toMatchObject({ kind: 'group_dm', name: 'Friday', nameSource: 'interaction', memberCount: 4 });

    // A rename shows up with the next interaction; one without a name keeps the old one.
    communities.seen({ id: 'gdm1', kind: 'group_dm', name: 'Saturday', memberCount: null });
    communities.seen({ id: 'gdm1', kind: 'group_dm', name: null, memberCount: 5 });
    expect(row('gdm1')).toMatchObject({ name: 'Saturday', memberCount: 5 });

    db.insert(discordCommunities).values({ id: 'old', firstSeenAt: 1, lastSeenAt: 1 }).run();
    communities.seenRoom({ guildId: null, channelId: 'old' });
    expect(row('old')?.kind).toBe('private');
    communities.seen({ id: 'old', kind: 'dm' });
    expect(row('old')).toMatchObject({ kind: 'dm', name: null, memberCount: null, locale: null });

    // Website rooms belong to no Discord community, and channels are never looked up as servers.
    communities.seenRoom({ guildId: null, channelId: null });
    await communities.idle();
    expect(lookups).not.toHaveBeenCalled();
    expect(db.select().from(discordCommunities).all()).toHaveLength(2);
  });

  it('fills in communities from a database the previous release wrote, classifying only what stored rows prove', async () => {
    const { db, discord, time, communities, row } = await setup();
    const session = (id: string, guildId: string | null, at: number) => ({
      id,
      mode: 'standard',
      status: 'finished' as const,
      roomId: `d:${id}`,
      guildId,
      origin: { kind: 'table' as const },
      config: {},
      seats: [],
      state: {},
      rev: 0,
      abandoned: [],
      rematch: { requestedBy: [], left: [], nextSessionId: null },
      gameIds: [],
      createdAt: at,
      startedAt: at,
      updatedAt: at + 10,
    });
    db.insert(gameSessions)
      .values([session('s1', 'g1', 1000), session('s2', 'g1', 5000), session('s3', null, 6000)])
      .run();
    const player = { kind: 'user', id: 'u1', name: 'A' } as never;
    db.insert(games)
      .values({
        id: 'gm1',
        mode: 'standard',
        origin: 'live',
        white: player,
        black: player,
        initialFen: 'x',
        moves: '',
        termination: 'checkmate',
        guildId: 'g1',
        createdAt: 9000,
        endedAt: 9000,
      })
      .run();
    const tournament = (id: string, guildId: string | null, communityId: string | null, roomId: string) => ({
      id,
      format: 'arena' as const,
      name: 'T',
      roomId,
      guildId,
      communityId,
      host: player,
      timeControl: { initialMs: 60_000, incrementMs: 0 },
      status: 'finished' as const,
      round: 0,
      createdAt: 2000,
    });
    db.insert(tournaments)
      .values([tournament('t1', null, 'pc1', 'd:inst'), tournament('t2', null, 'w:abc', 'w:abc')])
      .run();
    // A website tournament's plays are kept under its room id: no Discord community.
    db.insert(communityPlays)
      .values({
        communityId: 'w:abc',
        day: 1,
        key: 't:t2:started',
        at: 2000,
        play: { kind: 'tournament', event: 'started', format: 'arena', name: 'T', winnerId: null },
      })
      .run();
    // The Daily quest's members table holds servers and channels alike.
    db.insert(dailyGuildMembers)
      .values([
        { guildId: 'g1', userId: 'u1', seenAt: 500 },
        { guildId: 'pc1', userId: 'u1', seenAt: 3000 },
        { guildId: 'x1', userId: 'u1', seenAt: 4000 },
        { guildId: 'g2', userId: 'u1', seenAt: 4000 },
      ])
      .run();
    // g2 turns out to be a server the bot can see; x1 is anyone's guess.
    discord.guilds.set('g2', guild('Found', { id: 'g2' }));

    communities.start();
    await communities.idle();
    expect(row('g1')).toMatchObject({ kind: 'guild', firstSeenAt: 500, lastSeenAt: 9000, checkedAt: time.t });
    expect(row('pc1')).toMatchObject({ kind: 'private', firstSeenAt: 2000, lastSeenAt: 3000, checkedAt: null });
    expect(row('x1')).toMatchObject({ kind: 'unknown', checkedAt: time.t, name: null });
    expect(row('g2')).toMatchObject({ kind: 'guild', name: 'Found', nameSource: 'bot' });
    expect(row('w:abc')).toBeUndefined();

    // Every start runs it again without losing anything learned since.
    communities.seen({ id: 'x1', kind: 'dm' });
    communities.start();
    expect(row('x1')?.kind).toBe('dm');
    expect(row('g1')).toMatchObject({ firstSeenAt: 500, lastSeenAt: 9000 });
    expect(db.select().from(discordCommunities).all()).toHaveLength(4);
  });
});

describe('Discord guild lookups', () => {
  const answer = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it('reads a server, and treats 403 and 404 as "not visible"', async () => {
    const discord = new DiscordApi(testEnv);
    vi.stubGlobal(
      'fetch',
      answer(200, {
        id: '1',
        name: 'Club',
        icon: null,
        approximate_member_count: 3,
        approximate_presence_count: 1,
        preferred_locale: 'tr',
        roles: [],
      }),
    );
    expect(await discord.getGuild('1')).toEqual({
      id: '1',
      name: 'Club',
      icon: null,
      approximate_member_count: 3,
      approximate_presence_count: 1,
      preferred_locale: 'tr',
    });
    vi.stubGlobal('fetch', answer(403, { code: 50001 }));
    expect(await discord.getGuild('1')).toBeNull();
    vi.stubGlobal('fetch', answer(404, { code: 10004 }));
    expect(await discord.getGuildPreview('1')).toBeNull();
    vi.stubGlobal('fetch', answer(500));
    await expect(discord.getGuildPreview('1')).rejects.toBeInstanceOf(DiscordApiError);
  });
});
