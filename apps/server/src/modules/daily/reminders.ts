import { DEFAULT_LOCALE, type Locale, matchLocale } from '@rok/shared';
import { and, eq, lt } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor, UserError } from '../../i18n';
import { type BotMessage, type DiscordApi, DiscordApiError } from '../../platform/discord';
import { captureError } from '../../platform/errors';
import type { TimeSource } from '../../sessions/time';
import { DAILY_PATH } from '../interactions/commands';
import { playNowRow } from '../interactions/launches';
import { DAY_MS, dayNumberAt, dayStartMs } from './schedule';
import { dailyReminders } from './schema';
import type { StreakInfo } from './scoring';

const HOUR_MS = 3_600_000;
/** How long before the next quest (midnight UTC) reminders go out: evening in Europe, daytime in the Americas. */
export const REMIND_BEFORE_MS = 6 * HOUR_MS;
/** Turning reminders on again within this long sends no second hello. */
const HELLO_EVERY_MS = 60_000;

export interface DailyRemindersDeps {
  db: Db;
  discord: DiscordApi;
  time: TimeSource;
  streakOf: (userId: string) => StreakInfo;
  /** A link to the quest for messages without a button; null when Play now! buttons work. */
  questUrl: string | null;
}

/**
 * Discord messages to players who asked for one before their streak ends. Once a day,
 * REMIND_BEFORE_MS before the next quest, everyone who would lose their streak tonight gets one: they
 * haven't finished today's quest and have no freeze. The bot can only write to people who share a
 * server with it or added Rok to their account, and who allow messages; turning reminders on says
 * hello, so the player finds out right away.
 */
export class DailyReminders {
  private readonly db: Db;
  private readonly discord: DiscordApi;
  private readonly time: TimeSource;
  private readonly streakOf: (userId: string) => StreakInfo;
  private readonly questUrl: string | null;
  private readonly helloAt = new Map<string, number>();
  private timer: unknown = null;
  private round: Promise<void> | null = null;
  private stopped = false;

  constructor(deps: DailyRemindersDeps) {
    this.db = deps.db;
    this.discord = deps.discord;
    this.time = deps.time;
    this.streakOf = deps.streakOf;
    this.questUrl = deps.questUrl;
    this.schedule();
  }

  isOn(userId: string): boolean {
    return this.db.select().from(dailyReminders).where(eq(dailyReminders.userId, userId)).get() !== undefined;
  }

  /** Turns reminders on (once Discord delivered the hello) or off; returns whether they're on. */
  async set(userId: string, on: boolean, locale: Locale): Promise<boolean> {
    if (!on) {
      this.db.delete(dailyReminders).where(eq(dailyReminders.userId, userId)).run();
      return false;
    }
    const now = this.time.now();
    for (const [id, at] of this.helloAt) if (now - at >= HELLO_EVERY_MS) this.helloAt.delete(id);
    if (!this.helloAt.has(userId)) {
      const i18n = i18nFor(locale);
      const hello = i18n._("Streak reminders are on. I'll message you here when your Daily quest streak is about to end.");
      if (!(await this.send(userId, hello, locale))) {
        throw new UserError(
          'PRECONDITION_FAILED',
          /*i18n*/ "Discord won't let Rok message you. Allow direct messages, and add Rok to your account or join a server that has it.",
        );
      }
      this.helloAt.set(userId, now);
    }
    this.db
      .insert(dailyReminders)
      .values({ userId, locale, createdAt: now })
      .onConflictDoUpdate({ target: dailyReminders.userId, set: { locale } })
      .run();
    return true;
  }

  stop(): void {
    this.stopped = true;
    this.time.clearTimeout(this.timer);
    this.timer = null;
  }

  /** Resolves once no round is going out (tests). */
  async idle(): Promise<void> {
    await this.round;
  }

  /** Waits for today's reminder time, or sends right away when the server starts after it. */
  private schedule(): void {
    if (this.stopped) return;
    const now = this.time.now();
    const day = dayNumberAt(now);
    const at = dayStartMs(day + 1) - REMIND_BEFORE_MS;
    if (now < at) {
      this.timer = this.time.setTimeout(() => this.schedule(), at - now);
      return;
    }
    this.timer = this.time.setTimeout(() => this.schedule(), at + DAY_MS - now);
    this.round = this.remind(day).catch((err: unknown) => {
      console.warn('Streak reminders stopped:', err instanceof Error ? err.message : err);
      captureError(err, { job: 'daily-reminders' });
    });
  }

  private async remind(day: number): Promise<void> {
    const due = this.db.select().from(dailyReminders).where(lt(dailyReminders.remindedDay, day)).all();
    for (const { userId, locale: stored } of due) {
      const now = this.time.now();
      // A slow round may run past midnight: the streaks it was about are decided.
      if (this.stopped || dayNumberAt(now) !== day) return;
      const streak = this.streakOf(userId);
      if (streak.days === 0 || streak.freeze || streak.playedToday) continue;
      // Marked first: better no reminder than two.
      this.db
        .update(dailyReminders)
        .set({ remindedDay: day })
        .where(and(eq(dailyReminders.userId, userId), lt(dailyReminders.remindedDay, day)))
        .run();
      const locale = matchLocale(stored) ?? DEFAULT_LOCALE;
      const i18n = i18nFor(locale);
      const hours = Math.max(1, Math.round((dayStartMs(day + 1) - now) / HOUR_MS));
      const text = i18n._(
        "🔥 Your {days} day streak ends in {hours, plural, one {# hour} other {# hours}}. Play today's Daily quest to keep it, win or lose!",
        { days: streak.days, hours },
      );
      const content = `${text}\n-# ${i18n._('You can turn these reminders off in Settings.')}`;
      try {
        // They blocked Rok or left every server it is in: stop trying, and Settings shows it's off.
        if (!(await this.send(userId, content, locale))) this.db.delete(dailyReminders).where(eq(dailyReminders.userId, userId)).run();
      } catch (err) {
        console.warn('Streak reminder skipped:', err instanceof Error ? err.message : err);
        captureError(err, { job: 'daily-reminders' });
      }
    }
  }

  /** False when Discord says this person can't be messaged. */
  private async send(userId: string, content: string, locale: Locale): Promise<boolean> {
    const message: BotMessage = this.questUrl
      ? { content: `${content}\n${this.questUrl}` }
      : { content, components: [playNowRow(locale, DAILY_PATH)] };
    try {
      return (await this.discord.sendDirectMessage(userId, message)) !== null;
    } catch (err) {
      // 400: no such user (a dev account); 403: messages closed, or nothing in common with the bot.
      if (err instanceof DiscordApiError && (err.status === 400 || err.status === 403)) return false;
      throw err;
    }
  }
}
