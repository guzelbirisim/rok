import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import {
  communityPlays,
  dailyCards,
  dailyChannelCards,
  dailyGuildMembers,
  dailySummaries,
  gameSessions,
  games,
  tournaments,
} from '../../db/schema';
import { type DiscordApi, DiscordApiError } from '../../platform/discord';
import { captureError } from '../../platform/errors';
import type { Room } from '../../platform/rooms';
import type { TimeSource } from '../../sessions/time';
import { type CommunityKind, discordCommunities, type NameSource } from './schema';

/** A server's name and counts are looked up again at most this often, and only when it's used. */
export const REFRESH_MS = 24 * 3600_000;
/** A lookup that failed (Discord down, rate limited past the client's retries) waits this long. */
const RETRY_MS = 3600_000;
/** Seeing a community again within this writes nothing: last seen is kept to about this precision. */
const SEEN_WRITE_MS = 10 * 60_000;
/** Lookups run one at a time with this gap, so a burst of new servers never bursts Discord calls. */
const LOOKUP_GAP_MS = 1000;
/** Bounds the in-memory "written lately" map; clearing it only costs a few extra writes. */
const MAX_REMEMBERED = 10_000;

/** What one launch, interaction or Activity says about where Rok is used. */
export type Sighting =
  | { id: string; kind: 'guild'; locale?: string | null }
  | { id: string; kind: 'group_dm'; name?: string | null; memberCount?: number | null }
  | { id: string; kind: 'dm' | 'private' };

export interface CommunitiesDeps {
  db: Db;
  discord: DiscordApi;
  time: TimeSource;
  /** Default LOOKUP_GAP_MS; tests use 0. */
  lookupGapMs?: number;
}

/**
 * Keeps `discord_communities`: every Discord server, group DM and DM Rok is used in, with first and
 * last seen, and for servers the name, icon, counts and language Discord gives the bot (the server's
 * public preview when the bot isn't there). Recording a sighting is one small write at most and never
 * waits for Discord; lookups run in the background, one at a time, at most once a day per server.
 */
export class CommunitiesService {
  private readonly db: Db;
  private readonly discord: DiscordApi;
  private readonly time: TimeSource;
  private readonly gapMs: number;
  /** When each community's last seen was last written, and as what. */
  private readonly written = new Map<string, { at: number; kind: CommunityKind }>();
  private readonly queue: string[] = [];
  private readonly queued = new Set<string>();
  private readonly retryAt = new Map<string, number>();
  private running: Promise<void> | null = null;
  private gap: { timer: unknown; done: () => void } | null = null;
  private stopped = false;
  /** Rows by kind and name source, recounted after each write, so a metrics scrape never touches the database. */
  private known: { kind: CommunityKind; nameSource: NameSource; n: number }[] = [];

  constructor(deps: CommunitiesDeps) {
    this.db = deps.db;
    this.discord = deps.discord;
    this.time = deps.time;
    this.gapMs = deps.lookupGapMs ?? LOOKUP_GAP_MS;
  }

  /** Adds the communities already in the database, then looks up the servers never looked up. */
  start(): void {
    this.backfill();
    const unchecked = this.db
      .select({ id: discordCommunities.id })
      .from(discordCommunities)
      .where(sql`${discordCommunities.kind} in ('guild', 'unknown') and ${discordCommunities.checkedAt} is null`)
      .all();
    for (const { id } of unchecked) this.enqueue(id);
    this.recount();
  }

  stop(): void {
    this.stopped = true;
    this.queue.length = 0;
    if (this.gap) {
      this.time.clearTimeout(this.gap.timer);
      this.gap.done();
    }
  }

  /** Someone is in a Discord Activity room: its server, else its DM or group DM channel. */
  seenRoom(room: Pick<Room, 'guildId' | 'channelId'>): void {
    if (room.guildId) this.seen({ id: room.guildId, kind: 'guild' });
    else if (room.channelId) this.seen({ id: room.channelId, kind: 'private' });
  }

  /**
   * Records a sighting. Plain ones (an Activity room) write at most every few minutes per community;
   * ones carrying details (a language, a group name) or another kind always do. A server not looked
   * up for a day is queued for a lookup. Never throws: this runs on launches.
   */
  seen(sighting: Sighting): void {
    const now = this.time.now();
    const last = this.written.get(sighting.id);
    if (!hasDetails(sighting) && last?.kind === sighting.kind && now - last.at < SEEN_WRITE_MS) return;
    try {
      const row = this.upsert(sighting, now);
      if (this.written.size >= MAX_REMEMBERED) this.written.clear();
      this.written.set(sighting.id, { at: now, kind: sighting.kind });
      this.recount();
      if (row?.kind === 'guild' && (row.checkedAt === null || now - row.checkedAt >= REFRESH_MS)) this.enqueue(sighting.id);
    } catch (err) {
      captureError(err, { job: 'communities.seen' });
    }
  }

  /** Communities known, by kind and where the name came from (counts only, for metrics). */
  counts(): readonly { kind: CommunityKind; nameSource: NameSource; n: number }[] {
    return this.known;
  }

  private recount(): void {
    const t = discordCommunities;
    this.known = this.db
      .select({ kind: t.kind, nameSource: t.nameSource, n: sql<number>`count(*)` })
      .from(t)
      .groupBy(t.kind, t.nameSource)
      .all();
  }

  /** Resolves once queued lookups are done. */
  idle(): Promise<void> {
    return this.running ?? Promise.resolve();
  }

  /**
   * Rows for ids other tables already hold, with first and last seen from them, classified where a
   * stored row proves it: a `guild_id` column holds a server (rooms take it from the Activity's
   * location); a tournament's community that is neither a server nor its room is a DM or group DM
   * channel. Ids found only in community-keyed tables (server or channel) stay `unknown` until seen
   * again or found by a lookup; room ids (website tournaments are kept under theirs) are no Discord
   * community and are skipped. Idempotent: runs on every start.
   */
  private backfill(): void {
    const t = discordCommunities;
    this.db.run(sql`
      insert into ${t} (id, kind, first_seen_at, last_seen_at)
      select id, case max(weight) when 2 then 'guild' when 1 then 'private' else 'unknown' end, min(first), max(last) from (
        select ${gameSessions.guildId} as id, 2 as weight, min(${gameSessions.startedAt}) as first, max(${gameSessions.updatedAt}) as last
          from ${gameSessions} where ${gameSessions.guildId} is not null group by 1
        union all select ${games.guildId}, 2, min(${games.endedAt}), max(${games.endedAt})
          from ${games} where ${games.guildId} is not null group by 1
        union all select ${tournaments.guildId}, 2, min(${tournaments.createdAt}), max(coalesce(${tournaments.endedAt}, ${tournaments.createdAt}))
          from ${tournaments} where ${tournaments.guildId} is not null group by 1
        union all select ${dailyChannelCards.guildId}, 2, min(${dailyChannelCards.createdAt}), max(${dailyChannelCards.updatedAt})
          from ${dailyChannelCards} group by 1
        union all select ${tournaments.communityId}, 1, min(${tournaments.createdAt}), max(coalesce(${tournaments.endedAt}, ${tournaments.createdAt}))
          from ${tournaments}
          where ${tournaments.guildId} is null and ${tournaments.communityId} is not null and ${tournaments.communityId} != ${tournaments.roomId}
          group by 1
        union all select ${dailyGuildMembers.guildId}, 0, min(${dailyGuildMembers.seenAt}), max(${dailyGuildMembers.seenAt})
          from ${dailyGuildMembers} group by 1
        union all select ${dailyCards.communityId}, 0, min(${dailyCards.createdAt}), max(${dailyCards.updatedAt})
          from ${dailyCards} group by 1
        union all select ${dailySummaries.communityId}, 0, min(${dailySummaries.postedAt}), max(${dailySummaries.postedAt})
          from ${dailySummaries} group by 1
        union all select ${communityPlays.communityId}, 0, min(${communityPlays.at}), max(${communityPlays.at})
          from ${communityPlays} group by 1
      ) where id not like 'w:%' and id not like 'd:%' group by id
      on conflict (id) do update set
        kind = case when ${t.kind} = 'unknown' then excluded.kind else ${t.kind} end,
        first_seen_at = min(${t.firstSeenAt}, excluded.first_seen_at),
        last_seen_at = max(${t.lastSeenAt}, excluded.last_seen_at)`);
  }

  private upsert(sighting: Sighting, now: number): { kind: CommunityKind; checkedAt: number | null } | undefined {
    const t = discordCommunities;
    const details =
      sighting.kind === 'guild'
        ? { locale: sighting.locale ?? null }
        : sighting.kind === 'group_dm'
          ? {
              name: sighting.name ?? null,
              nameSource: sighting.name ? ('interaction' as const) : ('none' as const),
              memberCount: sighting.memberCount ?? null,
              refreshedAt: now,
            }
          : {};
    return this.db
      .insert(t)
      .values({ id: sighting.id, kind: sighting.kind, firstSeenAt: now, lastSeenAt: now, ...details })
      .onConflictDoUpdate({
        target: t.id,
        set: {
          lastSeenAt: sql`max(${t.lastSeenAt}, excluded.last_seen_at)`,
          // A specific kind is final (an id is one thing); `private` only replaces `unknown`.
          kind: sql`case when excluded.kind in ('guild', 'group_dm', 'dm') or ${t.kind} = 'unknown' then excluded.kind else ${t.kind} end`,
          ...(sighting.kind === 'guild' && { locale: sql`coalesce(excluded.locale, ${t.locale})` }),
          ...(sighting.kind === 'group_dm' && {
            name: sql`coalesce(excluded.name, ${t.name})`,
            nameSource: sql`case when excluded.name is null then ${t.nameSource} else 'interaction' end`,
            memberCount: sql`coalesce(excluded.member_count, ${t.memberCount})`,
            refreshedAt: now,
          }),
        },
      })
      .returning({ kind: t.kind, checkedAt: t.checkedAt })
      .get();
  }

  private enqueue(id: string): void {
    if (this.stopped || this.queued.has(id)) return;
    const retry = this.retryAt.get(id);
    if (retry !== undefined && retry > this.time.now()) return;
    this.queued.add(id);
    this.queue.push(id);
    this.running ??= this.work();
  }

  /** Runs queued lookups one by one; `running` clears in the same tick the queue is found empty. */
  private async work(): Promise<void> {
    for (;;) {
      const id = this.queue.shift();
      if (id === undefined) {
        this.running = null;
        return;
      }
      await this.lookup(id);
      this.queued.delete(id);
      if (this.queue.length > 0 && this.gapMs > 0) {
        const { promise, resolve } = Promise.withResolvers<void>();
        this.gap = { timer: this.time.setTimeout(resolve, this.gapMs), done: resolve };
        await promise;
        this.gap = null;
      }
    }
  }

  /**
   * Asks Discord about a server: the bot first (name, counts, language), else the public preview.
   * Neither answering keeps what's stored (a server the bot left keeps its last name) and doesn't make
   * the id anything else: Discord answers the same for a private server and for a channel id.
   */
  private async lookup(id: string): Promise<void> {
    const t = discordCommunities;
    try {
      const bot = await this.discord.getGuild(id);
      const guild = bot ?? (await this.discord.getGuildPreview(id));
      const now = this.time.now();
      this.retryAt.delete(id);
      if (!guild) {
        this.db.update(t).set({ checkedAt: now }).where(eq(t.id, id)).run();
        return;
      }
      this.db
        .update(t)
        .set({
          // Discord answered for this id as a server, so it is one.
          kind: 'guild',
          name: guild.name,
          nameSource: bot ? 'bot' : 'preview',
          icon: guild.icon ?? null,
          memberCount: guild.approximate_member_count ?? undefined,
          presenceCount: guild.approximate_presence_count ?? undefined,
          locale: guild.preferred_locale ?? undefined,
          checkedAt: now,
          refreshedAt: now,
        })
        .where(eq(t.id, id))
        .run();
      this.recount();
    } catch (err) {
      this.retryAt.set(id, this.time.now() + RETRY_MS);
      // Discord trouble is counted by the client's request metrics; anything else is a bug.
      if (!(err instanceof DiscordApiError)) captureError(err, { job: 'communities.lookup' });
    }
  }
}

function hasDetails(sighting: Sighting): boolean {
  if (sighting.kind === 'guild') return !!sighting.locale;
  if (sighting.kind === 'group_dm') return sighting.name != null || sighting.memberCount != null;
  return false;
}
