import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** A player's repertoire lines: own and opponent moves from the start, UCI, for one color. */
export const repertoireLines = sqliteTable(
  'repertoire_lines',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    color: text('color').$type<'white' | 'black'>().notNull(),
    name: text('name').notNull(),
    /** UCI moves separated by spaces. */
    moves: text('moves').notNull(),
    /** `course:<id>`, `game:<id>` or `notice:<id>`. */
    source: text('source').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('repertoire_lines_user').on(t.userId)],
);

/** One card per position where the player is to move in their lines (Leitner box and due day). */
export const repertoireCards = sqliteTable(
  'repertoire_cards',
  {
    userId: text('user_id').notNull(),
    color: text('color').$type<'white' | 'black'>().notNull(),
    /** Position before the player's move (FEN without move counters). */
    epd: text('epd').notNull(),
    /** Accepted UCI moves here. */
    moves: text('moves', { mode: 'json' }).$type<string[]>().notNull(),
    box: integer('box').notNull().default(1),
    /** UTC epoch day it is due. */
    dueDay: integer('due_day').notNull(),
    /** Last answer, UCI, or null before the first review. */
    lastAnswer: text('last_answer'),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.color, t.epd] }), index('repertoire_cards_due').on(t.userId, t.dueDay)],
);

/** "Your game left your repertoire" notices, made after the coach reviews a game. */
export const repertoireNotices = sqliteTable(
  'repertoire_notices',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    gameId: text('game_id').notNull(),
    /** Half-move where the game left the repertoire. */
    ply: integer('ply').notNull(),
    kind: text('kind').$type<'left-line' | 'uncovered'>().notNull(),
    /** UCI: the repertoire move (left-line) or the engine's reply (uncovered). */
    suggestedMove: text('suggested_move'),
    dismissed: integer('dismissed', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('repertoire_notices_user').on(t.userId, t.gameId)],
);

/** Course quiz progress per own move: learned after two right answers on different days. */
export const openingQuiz = sqliteTable(
  'opening_quiz',
  {
    userId: text('user_id').notNull(),
    course: text('course').notNull(),
    ply: integer('ply').notNull(),
    /** UTC epoch day of the first right answer in the current count. */
    firstDay: integer('first_day'),
    learned: integer('learned', { mode: 'boolean' }).notNull().default(false),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.course, t.ply] })],
);
