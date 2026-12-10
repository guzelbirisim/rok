import { CHANGELOG, type ChangelogEntry, DEFAULT_LOCALE, releasedOn } from '@rok/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor } from '../../i18n';
import { ANNOUNCEMENT_CHANNEL, type BotMessage, type DiscordApi, DiscordApiError, type SentMessage } from '../../platform/discord';
import { captureError } from '../../platform/errors';
import type { TimeSource } from '../../sessions/time';
import { releaseAnnouncements } from './schema';

/** #announcements in the official Rok server (`guildId` in scripts/community/spec.json), an announcement channel. */
export const ANNOUNCEMENTS_CHANNEL_ID = '1578911472652652724';
/** The official Rok server itself (`guildId` in scripts/community/spec.json), whose invite the website offers. */
export const ROK_GUILD_ID = '1578899395435438200';
/** Older releases are never posted, so a fresh database doesn't post the whole history again. */
export const MAX_AGE_MS = 14 * 24 * 3600_000;
/** Rok's accent (`--accent` in the website's theme.css). */
const ACCENT = 0x3ce0ff;

/** `ANNOUNCE_RELEASES`: `post` sends, `dry-run` only logs what it would send, `off` does nothing. */
export type AnnounceMode = 'off' | 'post' | 'dry-run';

export interface ReleaseAnnouncerDeps {
  db: Db;
  discord: DiscordApi;
  time: Pick<TimeSource, 'now'>;
  mode: AnnounceMode;
  /** The website, linked from every post. */
  siteUrl: string;
  /** Default CHANGELOG; tests pass their own. */
  changelog?: readonly ChangelogEntry[];
  log?: (line: string) => void;
}

/**
 * Posts each release's What's new notes to the community server's #announcements, in English (public channels
 * are English), and publishes them to the servers that follow the channel. Runs once on start: every changelog
 * entry not posted yet and at most MAX_AGE_MS old goes out, oldest first, at most once.
 */
export class ReleaseAnnouncer {
  private readonly deps: ReleaseAnnouncerDeps;
  private readonly changelog: readonly ChangelogEntry[];
  private readonly log: (line: string) => void;

  constructor(deps: ReleaseAnnouncerDeps) {
    this.deps = deps;
    this.changelog = deps.changelog ?? CHANGELOG;
    this.log = deps.log ?? console.info;
  }

  /** Never throws: a failure is logged and reported, and the next start tries what wasn't claimed. */
  async announce(): Promise<void> {
    if (this.deps.mode === 'off') return;
    try {
      await this.announceDue();
    } catch (err) {
      fail('Release announcement failed', err);
    }
  }

  private async announceDue(): Promise<void> {
    const { db, discord, time, mode, siteUrl } = this.deps;
    const posted = new Set(
      db
        .select({ id: releaseAnnouncements.id })
        .from(releaseAnnouncements)
        .all()
        .map((r) => r.id),
    );
    const due = this.changelog.filter((e) => !posted.has(e.id) && time.now() - releasedOn(e).getTime() <= MAX_AGE_MS).reverse();
    if (!due.length) return;
    if (mode === 'dry-run') {
      for (const entry of due)
        this.log(`Dry run, would post release ${entry.id} to #announcements: ${JSON.stringify(releaseMessage(entry, siteUrl))}`);
      return;
    }
    const channel = await discord.getChannel(ANNOUNCEMENTS_CHANNEL_ID);
    if (!channel) throw new Error('The #announcements channel is gone or the bot cannot see it');
    for (const entry of due) {
      if (!(await this.post(entry, channel.type === ANNOUNCEMENT_CHANNEL))) return;
    }
  }

  /** Claims the entry, posts it and publishes it; false when the post failed (later entries wait for the next start). */
  private async post(entry: ChangelogEntry, publish: boolean): Promise<boolean> {
    const { db, discord, time, siteUrl } = this.deps;
    // Claimed before posting: if the server dies before Discord answers, the release stays unannounced
    // rather than posted twice.
    db.insert(releaseAnnouncements).values({ id: entry.id, announcedAt: time.now() }).run();
    const claim = eq(releaseAnnouncements.id, entry.id);
    let sent: SentMessage | null;
    try {
      sent = await discord.createMessage(ANNOUNCEMENTS_CHANNEL_ID, releaseMessage(entry, siteUrl));
    } catch (err) {
      // Discord refused it (no access, bad request), so no message exists: the next start tries again. A network
      // failure or a Discord 5xx might have posted it, so the claim stays.
      if (err instanceof DiscordApiError && err.status < 500) db.delete(releaseAnnouncements).where(claim).run();
      fail(`Posting release ${entry.id} failed`, err);
      return false;
    }
    if (!sent) {
      db.delete(releaseAnnouncements).where(claim).run();
      fail(`Posting release ${entry.id} failed`, new Error('The #announcements channel is gone'));
      return false;
    }
    db.update(releaseAnnouncements).set({ messageId: sent.id }).where(claim).run();
    if (publish) {
      try {
        await discord.crosspost(ANNOUNCEMENTS_CHANNEL_ID, sent.id);
      } catch (err) {
        // The post is up in #announcements; only following servers miss it. Publishing by hand fixes that.
        fail(`Publishing release ${entry.id} failed`, err);
      }
    }
    this.log(`Announced release ${entry.id} in #announcements.`);
    return true;
  }
}

/** The post: the release day and its notes in English, and a link to Rok. */
export function releaseMessage(entry: ChangelogEntry, siteUrl: string): BotMessage {
  const english = i18nFor(DEFAULT_LOCALE);
  const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(releasedOn(entry));
  const notes = entry.notes.map((note) => `• ${english._(note)}`);
  return {
    embeds: [
      {
        title: "What's new in Rok",
        url: siteUrl,
        color: ACCENT,
        description: [`**${day}**`, ...notes, '', `Play now: ${siteUrl}`].join('\n'),
      },
    ],
  };
}

function fail(what: string, err: unknown): void {
  console.warn(`${what}:`, err instanceof Error ? err.message : err);
  captureError(err, { job: 'release-announcement' });
}
