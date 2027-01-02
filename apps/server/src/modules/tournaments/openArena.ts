import { DEFAULT_LOCALE, type Locale, matchLocale, OPEN_ARENA, OPEN_COMMUNITY } from '@rok/shared';
import { and, eq, isNull, ne, or } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor } from '../../i18n';
import type { DiscordApi } from '../../platform/discord';
import { captureError } from '../../platform/errors';
import type { TimeSource } from '../../sessions/time';
import { OptInMessages } from '../interactions/optIn';
import { arenaReminders, tournaments } from './schema';
import type { TournamentService } from './service';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
export const ARENA_REMIND_BEFORE_MS = 15 * 60_000;

/** The first daily start after `now`. */
export function nextOpenArena(now: number): number {
  const today = now - (now % DAY_MS) + OPEN_ARENA.hourUtc * HOUR_MS;
  return today > now ? today : today + DAY_MS;
}

export interface OpenArenaDeps {
  db: Db;
  discord: DiscordApi;
  tournaments: TournamentService;
  time: TimeSource;
  /** Origin for a plain link in messages without a button; null when Play now! buttons work. */
  siteUrl: string | null;
}

/**
 * Keeps the daily Open Arena coming (the next one is always there to join; `TournamentService` starts and ends
 * it) and messages the players who asked for a reminder ARENA_REMIND_BEFORE_MS before it starts.
 */
export class OpenArenaService {
  private readonly db: Db;
  private readonly tournaments: TournamentService;
  private readonly time: TimeSource;
  private readonly messages: OptInMessages;
  private timer: unknown = null;
  private round: Promise<void> | null = null;
  private stopped = false;

  constructor(deps: OpenArenaDeps) {
    this.db = deps.db;
    this.tournaments = deps.tournaments;
    this.time = deps.time;
    this.messages = new OptInMessages(deps);
    this.tick();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.time.clearTimeout(this.timer);
  }

  /** Resolves once no reminders are going out (tests). */
  async idle(): Promise<void> {
    await this.round;
  }

  remindsMe(userId: string): boolean {
    return this.db.select().from(arenaReminders).where(eq(arenaReminders.userId, userId)).get() !== undefined;
  }

  /** Turns reminders on (once Discord delivered the hello) or off; returns whether they're on. */
  async setReminder(userId: string, on: boolean, locale: Locale): Promise<boolean> {
    if (!on) {
      this.db.delete(arenaReminders).where(eq(arenaReminders.userId, userId)).run();
      return false;
    }
    if (this.remindsMe(userId)) return true;
    const content = i18nFor(locale)._("Arena reminders are on. I'll message you here shortly before each Open Arena.");
    await this.messages.hello(userId, { content, locale, path: '/play' });
    this.db.insert(arenaReminders).values({ userId, locale }).onConflictDoNothing().run();
    return true;
  }

  /** Makes sure the next arena exists, sends its reminders when it's time, and comes back for whatever is next. */
  private tick(): void {
    if (this.stopped) return;
    const now = this.time.now();
    const startsAt = nextOpenArena(now);
    const id = this.arenaAt(startsAt) ?? this.tournaments.createOpen(startsAt);
    const remindAt = startsAt - ARENA_REMIND_BEFORE_MS;
    if (now >= remindAt) {
      this.round = this.remind(id, startsAt).catch((err: unknown) => {
        console.warn('Arena reminders stopped:', err instanceof Error ? err.message : err);
        captureError(err, { job: 'arena-reminders' });
      });
    }
    this.timer = this.time.setTimeout(() => this.tick(), (now >= remindAt ? startsAt : remindAt) - now);
  }

  private arenaAt(startsAt: number): string | undefined {
    return this.db
      .select({ id: tournaments.id })
      .from(tournaments)
      .where(and(eq(tournaments.communityId, OPEN_COMMUNITY), eq(tournaments.startsAt, startsAt)))
      .get()?.id;
  }

  private async remind(id: string, startsAt: number): Promise<void> {
    const due = this.db
      .select()
      .from(arenaReminders)
      .where(or(isNull(arenaReminders.remindedId), ne(arenaReminders.remindedId, id)))
      .all();
    for (const { userId, locale: stored } of due) {
      const minutes = Math.round((startsAt - this.time.now()) / 60_000);
      if (this.stopped || minutes < 1) return;
      // Marked first: better no reminder than two.
      this.db.update(arenaReminders).set({ remindedId: id }).where(eq(arenaReminders.userId, userId)).run();
      const locale = matchLocale(stored) ?? DEFAULT_LOCALE;
      const i18n = i18nFor(locale);
      const text = i18n._('⚔️ The Open Arena starts in {minutes, plural, one {# minute} other {# minutes}}. Everyone is welcome!', {
        minutes,
      });
      const content = `${text}\n-# ${i18n._('You can turn these reminders off in Settings.')}`;
      try {
        // They blocked Rok or left every server it is in: stop trying, and Settings shows it's off.
        if (!(await this.messages.send(userId, { content, locale, path: `/tournaments/${id}` }))) {
          this.db.delete(arenaReminders).where(eq(arenaReminders.userId, userId)).run();
        }
      } catch (err) {
        console.warn('Arena reminder skipped:', err instanceof Error ? err.message : err);
        captureError(err, { job: 'arena-reminders' });
      }
    }
  }
}
