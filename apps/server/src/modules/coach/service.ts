import type { Side } from '@rok/rules';
import {
  DEFAULT_LOCALE,
  type LibraryTheme,
  type Locale,
  type PlanItem,
  type PlanItemView,
  type PlanView,
  type PuzzleTheme,
  type PuzzleView,
  WEAK_SPOTS_MIN_GAMES,
  WEAK_SPOTS_WINDOW,
  type WeakSpotsView,
} from '@rok/shared';
import { and, count, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import type { ChessEngine } from '../../engine/engine';
import { i18nFor, UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import type { GamesService } from '../games/service';
import { type Translate, translator } from '../learn/localize';
import type { LearnService } from '../learn/service';
import { courses } from '../openings/courses';
import type { OwnPuzzles, PuzzlesService } from '../puzzles/service';
import { CoachAnalysis, type OpeningLookup } from './analysis';
import { composePlan, itemMinutes, planProgressId, shownPracticeStreak, streakAfterFinish, weekOf } from './plan';
import { REVIEW_VERSION } from './review';
import { coachPlans, coachPuzzles, coachReviews } from './schema';
import { type StoredReview, weakSpots } from './weakSpots';

export interface CoachServiceDeps {
  db: Db;
  engine: ChessEngine;
  games: GamesService;
  events: EventBus;
  learn: LearnService;
  puzzles: PuzzlesService;
  /** Names a game's opening and the course for it (the openings module). */
  openingOf?: OpeningLookup;
  now?: () => number;
  /** Engine-busy back-off for the analysis job (tests use 0). */
  retryMs?: number;
}

type PuzzleRow = typeof coachPuzzles.$inferSelect;

const puzzleView = (p: PuzzleRow): PuzzleView => ({
  id: p.id,
  fen: p.fen,
  moves: p.moves.split(' '),
  rating: 0,
  themes: [p.theme],
  rated: false,
  fromGame: { gameId: p.gameId, opponent: p.opponent, playedAt: p.playedAt },
});

/** A plan item's title in the player's language. Plans are stored in English, the catalog's own text. */
function localizeItem(item: PlanItem, t: Translate): PlanItem {
  switch (item.kind) {
    case 'lesson':
    case 'skill':
    case 'drill':
      return { ...item, title: t(item.title) };
    case 'course':
      return { ...item, title: t(courses().get(item.course)?.source.title ?? item.title) };
    default:
      return item;
  }
}

/**
 * Weak spots, the weekly plan and own-game puzzles (spec, Weak spots and plan). Reviews come from the
 * analysis job, which runs for players who open Learn or finish a live game after using the coach.
 */
export class CoachService implements OwnPuzzles {
  readonly analysis: CoachAnalysis;
  private readonly db: Db;
  private readonly learn: LearnService;
  private readonly puzzles: PuzzlesService;
  private readonly now: () => number;

  constructor(deps: CoachServiceDeps) {
    this.db = deps.db;
    this.learn = deps.learn;
    this.puzzles = deps.puzzles;
    this.now = deps.now ?? Date.now;
    this.analysis = new CoachAnalysis({ ...deps, now: this.now });
    // A finished live game updates the weak spots of players who already have reviews, without a reload.
    deps.events.on('session.finished', (e) => {
      if (e.mode !== 'standard') return;
      for (const seat of e.seats) if (seat.user && this.reviewCount(seat.user.id) > 0) this.analysis.queueUser(seat.user.id, true);
    });
  }

  /**
   * Games the coach has reviewed (Your weak spots opens at 5). Learn's overview asks on every visit, which is
   * also when the coach notices new games (computer games are saved without a server event).
   */
  analyzedGames(userId: string): number {
    this.analysis.queueUser(userId);
    return Math.min(WEAK_SPOTS_WINDOW, this.reviewCount(userId));
  }

  weakSpots(userId: string, locale: Locale = DEFAULT_LOCALE): WeakSpotsView {
    const pending = this.analysis.queueUser(userId, true);
    const reviews = this.latestReviews(userId);
    return {
      analyzed: reviews.length,
      pending,
      spots: reviews.length >= WEAK_SPOTS_MIN_GAMES ? weakSpots(reviews, i18nFor(locale)) : null,
    };
  }

  plan(userId: string, locale: Locale = DEFAULT_LOCALE): PlanView {
    const now = this.now();
    const week = weekOf(now);
    const profile = this.learn.profile(userId);
    const streak = shownPracticeStreak(profile.practiceStreak, profile.lastPlanWeek, week);
    const row = this.planRow(userId, week) ?? this.makePlan(userId, week);
    if (!row) return { week, items: null, minutes: 0, done: false, practiceStreak: streak };

    // Progress counts from when the plan was made, so a lesson finished earlier in the week isn't done already.
    const since = row.createdAt;
    const t = translator(locale);
    const items: PlanItemView[] = row.items.map((stored, i) => {
      const item = localizeItem(stored, t);
      const minutes = itemMinutes(item);
      if (item.kind === 'puzzles') {
        const progress = Math.min(item.count, this.puzzles.finishedSince(userId, since));
        return { ...item, minutes, progress, total: item.count, done: progress >= item.count };
      }
      const id = planProgressId(item);
      const done = (row.done[i] ?? false) || (id !== null && this.learn.passedSince(userId, id, since));
      return { ...item, minutes, progress: done ? 1 : 0, total: 1, done };
    });
    const done = items.every((i) => i.done);
    let practiceStreak = streak;
    if (done && profile.lastPlanWeek !== week) {
      practiceStreak = streakAfterFinish(profile.practiceStreak, profile.lastPlanWeek, week);
      this.learn.updateProfile(userId, { practiceStreak, lastPlanWeek: week });
    }
    return { week, items, minutes: items.reduce((s, i) => s + i.minutes, 0), done, practiceStreak };
  }

  /** Marks a plan step done by hand: the training game reports here when it ends. */
  planStep(userId: string, step: number, locale: Locale = DEFAULT_LOCALE): PlanView {
    const week = weekOf(this.now());
    const row = this.planRow(userId, week);
    if (!row?.items[step]) throw new UserError('NOT_FOUND', /*i18n*/ 'There is no plan step like that this week.');
    const done = row.items.map((_, i) => (row.done[i] ?? false) || i === step);
    this.db
      .update(coachPlans)
      .set({ done })
      .where(and(eq(coachPlans.userId, userId), eq(coachPlans.week, week)))
      .run();
    return this.plan(userId, locale);
  }

  nextOwn(userId: string, theme: PuzzleTheme, seen: ReadonlySet<string>): PuzzleView | null {
    const rows = this.db
      .select()
      .from(coachPuzzles)
      .where(and(eq(coachPuzzles.userId, userId), theme === 'mix' ? undefined : eq(coachPuzzles.theme, theme)))
      .orderBy(desc(coachPuzzles.playedAt), coachPuzzles.id)
      .all();
    const row = rows.find((r) => !seen.has(r.id));
    return row ? puzzleView(row) : null;
  }

  ownPuzzle(userId: string, id: string): PuzzleView | null {
    const row = this.db
      .select()
      .from(coachPuzzles)
      .where(and(eq(coachPuzzles.id, id), eq(coachPuzzles.userId, userId)))
      .get();
    return row ? puzzleView(row) : null;
  }

  private reviewCount(userId: string): number {
    const row = this.db
      .select({ n: count() })
      .from(coachReviews)
      .where(and(eq(coachReviews.userId, userId), eq(coachReviews.version, REVIEW_VERSION)))
      .get();
    return row?.n ?? 0;
  }

  private latestReviews(userId: string): StoredReview[] {
    return this.db
      .select({ motifs: coachReviews.motifs, phases: coachReviews.phases })
      .from(coachReviews)
      .where(and(eq(coachReviews.userId, userId), eq(coachReviews.version, REVIEW_VERSION)))
      .orderBy(desc(coachReviews.endedAt))
      .limit(WEAK_SPOTS_WINDOW)
      .all();
  }

  private planRow(userId: string, week: number) {
    return this.db
      .select()
      .from(coachPlans)
      .where(and(eq(coachPlans.userId, userId), eq(coachPlans.week, week)))
      .get();
  }

  /** This week's plan, made on the first visit once weak spots are open; null before that. */
  private makePlan(userId: string, week: number): typeof coachPlans.$inferSelect | null {
    const reviews = this.latestReviews(userId);
    if (reviews.length < WEAK_SPOTS_MIN_GAMES) return null;
    const openings = new Map<string, { name: string; course: StoredReview['phases']['opening']['course']; color: Side; n: number }>();
    let bestBotBeaten: number | null = null;
    for (const r of reviews) {
      const { name, course } = r.phases.opening;
      if (name) {
        const o = openings.get(name) ?? { name, course, color: r.phases.color, n: 0 };
        o.n++;
        openings.set(name, o);
      }
      if (r.phases.botBeaten !== null) bestBotBeaten = Math.max(bestBotBeaten ?? 0, r.phases.botBeaten);
    }
    const main = [...openings.values()].sort((a, b) => b.n - a.n)[0] ?? null;
    const whiteGames = reviews.filter((r) => r.phases.color === 'white').length;
    const seen = this.puzzles.seenIds(userId);
    const items = composePlan(
      {
        spots: weakSpots(reviews),
        overview: this.learn.overview(userId),
        mainOpening: main ?? { name: null, course: null, color: whiteGames * 2 >= reviews.length ? 'white' : 'black' },
        bestBotBeaten,
      },
      (theme: LibraryTheme) => this.nextOwn(userId, theme, seen) !== null,
    );
    const row = { userId, week, items, done: items.map(() => false), createdAt: this.now() };
    this.db.insert(coachPlans).values(row).onConflictDoNothing().run();
    return this.planRow(userId, week) ?? null;
  }
}
