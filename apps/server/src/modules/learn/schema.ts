import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Best result per player and Learn item (catalog id). Other modules write here only through LearnService.record. */
export const learnProgress = sqliteTable(
  'learn_progress',
  {
    userId: text('user_id').notNull(),
    /** Catalog progress id, e.g. "school/forks/knight-fork". */
    item: text('item').notNull(),
    /** Best stars, 0 to 3 (lessons, checkpoints, drills, courses). */
    stars: integer('stars').notNull().default(0),
    /** Skill items: the level number once passed, else null. */
    level: integer('level'),
    /** Best score, as a percentage of the total (skill levels). */
    score: integer('score'),
    /** Free-form state owned by the item's module (e.g. course moves learned). */
    data: text('data', { mode: 'json' }).$type<Record<string, unknown>>(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.item] })],
);

/** Every finished attempt, append-only, for history and the coach. */
export const learnAttempts = sqliteTable(
  'learn_attempts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id').notNull(),
    item: text('item').notNull(),
    exercise: text('exercise'),
    outcome: text('outcome').$type<'pass' | 'fail'>().notNull(),
    stars: integer('stars'),
    score: integer('score'),
    total: integer('total'),
    ms: integer('ms'),
    at: integer('at').notNull(),
  },
  (t) => [index('learn_attempts_user_at').on(t.userId, t.at)],
);

/** One row per player who opened Learn: puzzle rating and streaks, placement. */
export const learnProfiles = sqliteTable('learn_profiles', {
  userId: text('user_id').primaryKey(),
  puzzleLevel: integer('puzzle_level').notNull().default(600),
  puzzlesPlayed: integer('puzzles_played').notNull().default(0),
  puzzleStreak: integer('puzzle_streak').notNull().default(0),
  bestPuzzleStreak: integer('best_puzzle_streak').notNull().default(0),
  practiceStreak: integer('practice_streak').notNull().default(0),
  /** UTC Monday (epoch day) of the last finished weekly plan. */
  lastPlanWeek: integer('last_plan_week'),
  placementPassed: integer('placement_passed', { mode: 'boolean' }).notNull().default(false),
  updatedAt: integer('updated_at').notNull(),
});
