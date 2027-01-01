import { ratingPool } from '@rok/rules';
import { DEFAULT_LOCALE, type Locale, MATCH_TIMES, type MatchTime, matchLocale } from '@rok/shared';
import { and, asc, eq, lt, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor } from '../../i18n';
import type { DiscordApi } from '../../platform/discord';
import { captureError } from '../../platform/errors';
import type { EventBus } from '../../platform/events';
import type { SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import { OptInMessages } from '../interactions/optIn';
import type { LadderService } from '../rating/ladder';
import type { SafetyService } from '../safety/service';
import { opponentAlerts } from './schema';
import type { MatchmakingService } from './service';

const DAY_MS = 24 * 60 * 60_000;
/** Most alerts one player gets a day (UTC), and the least time between two. */
export const ALERTS_PER_DAY = 3;
export const ALERT_GAP_MS = 2 * 60 * 60_000;
/** One player's searches set off alerts at most this often, so starting and stopping can't spam anyone. */
export const SEARCHER_GAP_MS = 30 * 60_000;
/** How far apart the two ratings may be: about what the search itself reaches after 20 seconds. */
const NEAR = 300;
/** Told about one search. Few on purpose: only one of them can play. */
const PER_SEARCH = 5;

export interface OpponentAlertsDeps {
  db: Db;
  events: EventBus;
  discord: DiscordApi;
  sessions: SessionService;
  ladder: LadderService;
  safety: SafetyService;
  matchmaking: MatchmakingService;
  time: TimeSource;
  siteUrl: string | null;
}

/**
 * Discord messages to players who asked to hear when someone near their rating can't find an opponent. They never
 * say who is looking. Whoever waited longest for an alert goes first.
 */
export class OpponentAlerts {
  private readonly deps: OpponentAlertsDeps;
  private readonly messages: OptInMessages;
  private readonly searchedAt = new Map<string, number>();
  private readonly running = new Set<Promise<void>>();
  private readonly unsubscribe: () => void;
  private stopped = false;

  constructor(deps: OpponentAlertsDeps) {
    this.deps = deps;
    this.messages = new OptInMessages(deps);
    this.unsubscribe = deps.events.on('matchmaking.waiting', ({ userId, times }) => {
      const run = this.alert(userId, times)
        .catch((err: unknown) => {
          console.warn('Opponent alerts stopped:', err instanceof Error ? err.message : err);
          captureError(err, { job: 'opponent-alerts' });
        })
        .finally(() => this.running.delete(run));
      this.running.add(run);
    });
  }

  stop(): void {
    this.stopped = true;
    this.unsubscribe();
  }

  /** Resolves once no alerts are going out (tests). */
  async idle(): Promise<void> {
    await Promise.all(this.running);
  }

  isOn(userId: string): boolean {
    return this.deps.db.select().from(opponentAlerts).where(eq(opponentAlerts.userId, userId)).get() !== undefined;
  }

  /** Turns alerts on (once Discord delivered the hello) or off; returns whether they're on. */
  async set(userId: string, on: boolean, locale: Locale): Promise<boolean> {
    const { db } = this.deps;
    if (!on) {
      // The day's count goes too; the hello's own limit keeps toggling from being a way around it.
      db.delete(opponentAlerts).where(eq(opponentAlerts.userId, userId)).run();
      return false;
    }
    if (this.isOn(userId)) return true;
    const content = i18nFor(locale)._("Opponent alerts are on. I'll message you here when someone near your rating is looking for a game.");
    await this.messages.hello(userId, { content, locale, path: '/play' });
    db.insert(opponentAlerts).values({ userId, locale }).onConflictDoNothing().run();
    return true;
  }

  private async alert(searcher: string, times: readonly MatchTime[]): Promise<void> {
    const { db, matchmaking, time } = this.deps;
    const now = time.now();
    for (const [id, at] of this.searchedAt) if (now - at >= SEARCHER_GAP_MS) this.searchedAt.delete(id);
    if (this.searchedAt.has(searcher)) return;
    const people = this.nearby(searcher, times, now);
    if (people.length === 0) return;
    this.searchedAt.set(searcher, now);
    for (const { userId, locale: stored } of people) {
      // Found someone, gave up, or got an offer meanwhile: nobody else is needed.
      if (this.stopped || !matchmaking.isWaiting(searcher)) return;
      const row = eq(opponentAlerts.userId, userId);
      const at = time.now();
      const today = Math.floor(at / DAY_MS);
      // Counted first (better no message than two) and only if it's still their turn: another search may have told them
      // while this one was sending.
      const counted = db
        .update(opponentAlerts)
        .set({ day: today, sent: sql`case when ${opponentAlerts.day} = ${today} then ${opponentAlerts.sent} + 1 else 1 end`, lastAt: at })
        .where(and(row, this.mayHear(at)))
        .returning({ userId: opponentAlerts.userId })
        .all();
      if (counted.length === 0) continue;
      const locale = matchLocale(stored) ?? DEFAULT_LOCALE;
      const i18n = i18nFor(locale);
      const clocks = new Intl.ListFormat(locale, { type: 'disjunction' }).format(times);
      const text = i18n._('⚔️ Someone near your rating is looking for a {clocks} game right now. Open Rok and tap Find an opponent!', {
        clocks,
      });
      const content = `${text}\n-# ${i18n._('At most {max} of these a day. You can turn them off in Settings.', { max: ALERTS_PER_DAY })}`;
      try {
        // They blocked Rok or left every server it is in: stop trying, and Settings shows it's off.
        if (!(await this.messages.send(userId, { content, locale, path: '/play' }))) db.delete(opponentAlerts).where(row).run();
      } catch (err) {
        console.warn('Opponent alert skipped:', err instanceof Error ? err.message : err);
        captureError(err, { job: 'opponent-alerts' });
      }
    }
  }

  /** Rows of players who haven't been told too often: ALERT_GAP_MS since the last one, under ALERTS_PER_DAY today. */
  private mayHear(at: number) {
    return and(
      lt(opponentAlerts.lastAt, at - ALERT_GAP_MS),
      or(ne(opponentAlerts.day, Math.floor(at / DAY_MS)), lt(opponentAlerts.sent, ALERTS_PER_DAY)),
    );
  }

  /** Who to tell: near the searcher's rating at one of the clocks, free, not apart from them, and not told too often. */
  private nearby(searcher: string, times: readonly MatchTime[], now: number): (typeof opponentAlerts.$inferSelect)[] {
    const { db, ladder, safety, sessions, matchmaking } = this.deps;
    const rows = db
      .select()
      .from(opponentAlerts)
      .where(and(ne(opponentAlerts.userId, searcher), this.mayHear(now)))
      .orderBy(asc(opponentAlerts.lastAt))
      .all();
    if (rows.length === 0) return [];
    const apart = safety.apartFrom(searcher);
    const suspended = safety.suspendedIds();
    const ids = [searcher, ...rows.map((r) => r.userId)];
    const ratings = [...new Set(times.map((t) => ratingPool(MATCH_TIMES[t])))].map((pool) => ladder.current(ids, pool, null));
    return rows
      .filter(
        ({ userId }) =>
          !apart.has(userId) &&
          !suspended.has(userId) &&
          !matchmaking.isSearching(userId) &&
          !sessions.playingNow(userId) &&
          ratings.some((of) => Math.abs(of[userId]!.rating - of[searcher]!.rating) <= NEAR),
      )
      .slice(0, PER_SEARCH);
  }
}
