import { levelPassed } from '@rok/rules';
import { DEFAULT_LOCALE, type LearnOverview, type LearnRecordInput, type Locale, PLACEMENT_PASS, parseLearnItem } from '@rok/shared';
import { and, eq, gte } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import { buildOverview, type ProgressState } from './overview';
import { learnAttempts, learnProfiles, learnProgress } from './schema';

/** Puzzle rating and streaks plus the last finished plan week, stored in learn_profiles. */
export interface LearnProfile {
  puzzleLevel: number;
  puzzlesPlayed: number;
  puzzleStreak: number;
  bestPuzzleStreak: number;
  practiceStreak: number;
  /** UTC Monday (epoch day) of the last finished weekly plan. */
  lastPlanWeek: number | null;
}

export interface LearnServiceDeps {
  db: Db;
  now?: () => number;
  /** Games the coach has analyzed for a player; Your weak spots opens at 5. The coach module provides it. */
  analyzedGames?: (userId: string) => number;
  /** Where 'learn.recorded' goes (achievements); tests may leave it out. */
  events?: EventBus;
}

declare module '../../platform/events' {
  interface AppEvents {
    /** A Learn result was stored for the player. */
    'learn.recorded': { userId: string; item: string };
  }
}

const PUZZLE_START_LEVEL = 600;

/**
 * Learn progress: one best result per catalog item plus an attempt log. Grading happens in the browser
 * (spec decision 9); this checks ids, bounds and unlock order, and keeps the best result.
 * Other Learn modules write progress only through `record`.
 */
export class LearnService {
  private readonly db: Db;
  private readonly now: () => number;
  private readonly events: EventBus | undefined;
  analyzedGames: (userId: string) => number;

  constructor(deps: LearnServiceDeps) {
    this.db = deps.db;
    this.now = deps.now ?? (() => Date.now());
    this.analyzedGames = deps.analyzedGames ?? (() => 0);
    this.events = deps.events;
  }

  overview(userId: string, locale: Locale = DEFAULT_LOCALE): LearnOverview {
    return buildOverview(this.state(userId), locale);
  }

  record(userId: string, input: LearnRecordInput, locale: Locale = DEFAULT_LOCALE): LearnOverview {
    const item = parseLearnItem(input.item);
    if (!item) throw new UserError('BAD_REQUEST', /*i18n*/ 'That Learn item does not exist.');
    const graded = item.kind === 'skill' ? input.score !== undefined : input.stars !== undefined;
    if (!graded)
      throw item.kind === 'skill'
        ? new UserError('BAD_REQUEST', /*i18n*/ 'Send a score.')
        : new UserError('BAD_REQUEST', /*i18n*/ 'Send stars.');
    if (input.outcome === 'pass' && item.kind !== 'skill' && (input.stars ?? 0) < 1)
      throw new UserError('BAD_REQUEST', /*i18n*/ 'A pass earns at least one star.');

    const now = this.now();
    const stars = input.outcome === 'pass' ? (input.stars ?? 0) : 0;
    const pct = input.score !== undefined && input.total !== undefined ? Math.round((input.score * 100) / input.total) : null;
    const passedLevel =
      item.kind === 'skill' && input.outcome === 'pass' && levelPassed(input.score ?? 0, input.total ?? 0) ? item.level : null;

    this.db.transaction((tx) => {
      tx.insert(learnAttempts)
        .values({
          userId,
          item: input.item,
          exercise: input.exercise ?? null,
          outcome: input.outcome,
          stars: input.stars ?? null,
          score: input.score ?? null,
          total: input.total ?? null,
          ms: input.ms ?? null,
          at: now,
        })
        .run();
      const old = tx
        .select()
        .from(learnProgress)
        .where(and(eq(learnProgress.userId, userId), eq(learnProgress.item, input.item)))
        .get();
      const next = {
        stars: Math.max(old?.stars ?? 0, stars),
        level: old?.level ?? passedLevel,
        score: pct === null ? (old?.score ?? null) : Math.max(old?.score ?? 0, pct),
        updatedAt: now,
      };
      tx.insert(learnProgress)
        .values({ userId, item: input.item, ...next })
        .onConflictDoUpdate({ target: [learnProgress.userId, learnProgress.item], set: next })
        .run();
    });
    this.events?.emit('learn.recorded', { userId, item: input.item });
    return this.overview(userId, locale);
  }

  /**
   * The player's best stars per item under one catalog area (`prefix` like "opening" or "drill"), keyed by the
   * full item id. Matches `prefix + '/'`, so "drill" never picks up "drills/...". For other Learn modules' lists.
   */
  bestStars(userId: string, prefix: string): Record<string, number> {
    const area = `${prefix.replace(/\/+$/, '')}/`;
    const rows = this.db
      .select({ item: learnProgress.item, stars: learnProgress.stars })
      .from(learnProgress)
      .where(eq(learnProgress.userId, userId))
      .all();
    return Object.fromEntries(rows.filter((r) => r.item.startsWith(area)).map((r) => [r.item, r.stars]));
  }

  /** The placement check (decision 5): 5 of 6 solved opens Advanced training for good. */
  placement(userId: string, solved: number, locale: Locale = DEFAULT_LOCALE): { passed: boolean; overview: LearnOverview } {
    const passed = solved >= PLACEMENT_PASS;
    if (passed) {
      const now = this.now();
      this.db
        .insert(learnProfiles)
        .values({ userId, placementPassed: true, updatedAt: now })
        .onConflictDoUpdate({ target: learnProfiles.userId, set: { placementPassed: true, updatedAt: now } })
        .run();
    }
    return { passed, overview: this.overview(userId, locale) };
  }

  /** Puzzle rating, streaks and the weekly plan week; defaults for a player without a row. */
  profile(userId: string): LearnProfile {
    const row = this.db.select().from(learnProfiles).where(eq(learnProfiles.userId, userId)).get();
    return {
      puzzleLevel: row?.puzzleLevel ?? PUZZLE_START_LEVEL,
      puzzlesPlayed: row?.puzzlesPlayed ?? 0,
      puzzleStreak: row?.puzzleStreak ?? 0,
      bestPuzzleStreak: row?.bestPuzzleStreak ?? 0,
      practiceStreak: row?.practiceStreak ?? 0,
      lastPlanWeek: row?.lastPlanWeek ?? null,
    };
  }

  /** Upserts profile fields (puzzles and the coach plan write here). */
  updateProfile(userId: string, patch: Partial<LearnProfile>): void {
    const set = { ...patch, updatedAt: this.now() };
    this.db
      .insert(learnProfiles)
      .values({ userId, ...set })
      .onConflictDoUpdate({ target: learnProfiles.userId, set })
      .run();
  }

  /** Whether the player passed exactly this item at or after `since` (ms). */
  passedSince(userId: string, item: string, since: number): boolean {
    const row = this.db
      .select({ id: learnAttempts.id })
      .from(learnAttempts)
      .where(
        and(
          eq(learnAttempts.userId, userId),
          eq(learnAttempts.item, item),
          eq(learnAttempts.outcome, 'pass'),
          gte(learnAttempts.at, since),
        ),
      )
      .get();
    return !!row;
  }

  private state(userId: string): ProgressState {
    const rows = this.db
      .select({ item: learnProgress.item, stars: learnProgress.stars, level: learnProgress.level })
      .from(learnProgress)
      .where(eq(learnProgress.userId, userId))
      .all();
    const placed = this.db
      .select({ placementPassed: learnProfiles.placementPassed })
      .from(learnProfiles)
      .where(eq(learnProfiles.userId, userId))
      .get();
    const profile = this.profile(userId);
    return {
      stars: new Map(rows.map((r) => [r.item, r.stars])),
      passed: new Set(rows.filter((r) => r.level !== null).map((r) => r.item)),
      placementPassed: placed?.placementPassed ?? false,
      puzzleLevel: profile.puzzleLevel,
      puzzleStreak: profile.puzzleStreak,
      practiceStreak: profile.practiceStreak,
      analyzedGames: this.analyzedGames(userId),
    };
  }
}
