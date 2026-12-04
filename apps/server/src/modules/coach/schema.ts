import type { Side } from '@rok/rules';
import type { LibraryTheme, PlanItem } from '@rok/shared';
import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { ReviewMotifs, ReviewPhases } from './review';

/** One review per stored game and player: what the coach's weak spots are computed from. */
export const coachReviews = sqliteTable(
  'coach_reviews',
  {
    gameId: text('game_id').notNull(),
    userId: text('user_id').notNull(),
    color: text('color').$type<Side>().notNull(),
    /** REVIEW_VERSION when it was made; older reviews are redone. */
    version: integer('version').notNull(),
    /** The player's average move accuracy, null without analyzed moves. */
    quality: real('quality'),
    motifs: text('motifs', { mode: 'json' }).$type<ReviewMotifs>().notNull(),
    phases: text('phases', { mode: 'json' }).$type<ReviewPhases>().notNull(),
    /** When the game ended, for "latest 20". */
    endedAt: integer('ended_at').notNull(),
    at: integer('at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.userId] }), index('coach_reviews_user').on(t.userId, t.endedAt)],
);

/** Puzzles cut from a player's own missed chances. Shown only to that player. */
export const coachPuzzles = sqliteTable(
  'coach_puzzles',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    gameId: text('game_id').notNull(),
    /** Half-move of the player's missed chance. */
    ply: integer('ply').notNull(),
    /** Position before the opponent's move that leads into the puzzle. */
    fen: text('fen').notNull(),
    /** UCI, the opponent's move first, then the solution. */
    moves: text('moves').notNull(),
    theme: text('theme').$type<LibraryTheme>().notNull(),
    opponent: text('opponent').notNull(),
    playedAt: integer('played_at').notNull(),
  },
  (t) => [index('coach_puzzles_user').on(t.userId, t.playedAt)],
);

/** The weekly plan, made once per UTC week. */
export const coachPlans = sqliteTable(
  'coach_plans',
  {
    userId: text('user_id').notNull(),
    /** UTC Monday, days since 1970-01-01. */
    week: integer('week').notNull(),
    items: text('items', { mode: 'json' }).$type<PlanItem[]>().notNull(),
    /** Steps the player marked done (the training game); other steps are read from progress. */
    done: text('done', { mode: 'json' }).$type<boolean[]>().notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.week] })],
);
