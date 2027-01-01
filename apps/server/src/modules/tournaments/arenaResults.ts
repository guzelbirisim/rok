import type { I18n } from '@lingui/core';
import { DEFAULT_LOCALE, type Locale, matchLocale, OPEN_COMMUNITY, type StandingRow } from '@rok/shared';
import { and, eq, isNull, lte, ne, or } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor } from '../../i18n';
import { type BotMessage, type DiscordApi, DiscordApiError } from '../../platform/discord';
import { captureError } from '../../platform/errors';
import type { EventBus } from '../../platform/events';
import type { TimeSource } from '../../sessions/time';
import { bold } from '../interactions/feed';
import { playNowRow } from '../interactions/launches';
import type { SafetyService } from '../safety/service';
import type { UsersService } from '../users/service';
import { arenaChannels } from './schema';
import type { TournamentService } from './service';

const MEDALS = ['🥇', '🥈', '🥉'];
/** Results a restart kept from going out are still posted this long after the arena. */
const CATCH_UP_MS = 3 * 60 * 60_000;

export interface ArenaResultsDeps {
  db: Db;
  events: EventBus;
  discord: DiscordApi;
  tournaments: TournamentService;
  users: UsersService;
  safety: SafetyService;
  time: TimeSource;
  /** Which of these players have opened Rok in a Discord server. */
  membersOf: (guildId: string, userIds: readonly string[]) => Set<string>;
  /** Origin for a plain link in posts without a button; null when Play now! buttons work. */
  siteUrl: string | null;
}

export interface ArenaSummary {
  players: number;
  games: number;
  /** Everyone who played and shows on leaderboards, best first, with their real places. */
  rows: readonly Pick<StandingRow, 'rank' | 'user' | 'points'>[];
}

/** The post: the top three, and the server's own best player when they aren't among them. */
export function resultsContent(i18n: I18n, { players, games, rows }: ArenaSummary, members: ReadonlySet<string>): string {
  const line = ({ user, points }: ArenaSummary['rows'][number]) =>
    i18n._('{name}, {points, plural, one {# point} other {# points}}', { name: bold(user.name), points });
  const lines = [
    `⚔️ ${bold(i18n._('Open Arena results'))}`,
    i18n._('{games, plural, one {# game} other {# games}}, {players, plural, one {# player} other {# players}}', { games, players }),
    ...rows.filter((r) => r.rank <= MEDALS.length).map((r) => `${MEDALS[r.rank - 1]} ${line(r)}`),
  ];
  const best = rows.find((r) => members.has(r.user.id));
  if (best && best.rank > MEDALS.length) {
    lines.push(`🏠 ${i18n._('Best from this server: {line} (place {rank})', { line: line(best), rank: best.rank })}`);
  }
  return lines.join('\n');
}

/** What `/arena-results` did. */
export type ArenaChannelChange = 'on' | 'off' | 'forbidden';

/**
 * Posts each Open Arena's results, as the bot, in the channels where a server's managers asked for them with
 * `/arena-results`: one channel per server. A channel Rok can no longer write to is forgotten.
 */
export class ArenaResultsService {
  private readonly deps: ArenaResultsDeps;
  private readonly unsubscribe: () => void;
  private round: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(deps: ArenaResultsDeps) {
    this.deps = deps;
    this.unsubscribe = deps.events.on('tournament.finished', ({ tournamentId, communityId, winnerId }) => {
      // Nobody played: nothing to tell.
      if (communityId !== OPEN_COMMUNITY || winnerId === null) return;
      this.queue(tournamentId, deps.time.now());
    });
    // It may have ended while nobody listened yet (on the way up), or the last process stopped halfway through posting.
    const missed = deps.tournaments.lastOpenArena(deps.time.now() - CATCH_UP_MS);
    if (missed) this.queue(missed.id, missed.endedAt);
  }

  private queue(tournamentId: string, endedAt: number): void {
    this.round = this.round
      .then(() => this.post(tournamentId, endedAt))
      .catch((err: unknown) => {
        console.warn('Arena results stopped:', err instanceof Error ? err.message : err);
        captureError(err, { job: 'arena-results' });
      });
  }

  stop(): void {
    this.stopped = true;
    this.unsubscribe();
  }

  /** Resolves once no results are going out (tests). */
  async idle(): Promise<void> {
    await this.round;
  }

  /** Turns the posts on in this channel, or off when they're already here. On, it says so in the channel, which also tests access. */
  async toggle(guildId: string, channelId: string, locale: Locale): Promise<ArenaChannelChange> {
    const { db, time } = this.deps;
    const row = eq(arenaChannels.guildId, guildId);
    if (db.select().from(arenaChannels).where(row).get()?.channelId === channelId) {
      db.delete(arenaChannels).where(row).run();
      return 'off';
    }
    const hello = i18nFor(locale)._('Open Arena results will be posted here every day. Use /arena-results here again to stop them.');
    if (!(await this.write(channelId, hello, locale, '/play'))) return 'forbidden';
    const values = { guildId, channelId, locale, createdAt: time.now() };
    db.insert(arenaChannels).values(values).onConflictDoUpdate({ target: arenaChannels.guildId, set: values }).run();
    return 'on';
  }

  private async post(tournamentId: string, endedAt: number): Promise<void> {
    const { db, tournaments, users, safety, membersOf } = this.deps;
    // A server that asked after the arena starts with the next one.
    const due = and(lte(arenaChannels.createdAt, endedAt), or(isNull(arenaChannels.postedId), ne(arenaChannels.postedId, tournamentId)));
    const channels = this.stopped ? [] : db.select().from(arenaChannels).where(due).all();
    if (channels.length === 0) return;
    const played = tournaments.standingsPage(tournamentId, 0, Number.MAX_SAFE_INTEGER, '').rows.filter((r) => r.games > 0);
    if (played.length === 0) return;
    const off = new Set([...users.hiddenFromBoards(), ...safety.suspendedIds()]);
    const summary: ArenaSummary = {
      players: played.length,
      games: played.reduce((n, r) => n + r.games, 0) / 2,
      rows: played.filter((r) => !off.has(r.user.id)),
    };
    const ids = summary.rows.map((r) => r.user.id);
    for (const { guildId, channelId, locale: stored } of channels) {
      if (this.stopped) return;
      const row = eq(arenaChannels.guildId, guildId);
      // Marked first: better no post than two.
      db.update(arenaChannels).set({ postedId: tournamentId }).where(row).run();
      const locale = matchLocale(stored) ?? DEFAULT_LOCALE;
      try {
        const content = resultsContent(i18nFor(locale), summary, membersOf(guildId, ids));
        if (!(await this.write(channelId, content, locale, `/tournaments/${tournamentId}`))) db.delete(arenaChannels).where(row).run();
      } catch (err) {
        console.warn('Arena results skipped:', err instanceof Error ? err.message : err);
        captureError(err, { job: 'arena-results' });
      }
    }
  }

  /** False when the channel is gone or Rok may not write there. */
  private async write(channelId: string, content: string, locale: Locale, path: string): Promise<boolean> {
    const { discord, siteUrl } = this.deps;
    const message: BotMessage = siteUrl
      ? { content: `${content}\n${siteUrl}${path}` }
      : { content, components: [playNowRow(locale, path)] };
    try {
      return (await discord.createMessage(channelId, message)) !== null;
    } catch (err) {
      if (err instanceof DiscordApiError && err.status === 403) return false;
      throw err;
    }
  }
}
