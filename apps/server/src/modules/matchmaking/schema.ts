import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Who wants a Discord message when someone near their rating is looking for a game. */
export const opponentAlerts = sqliteTable('opponent_alerts', {
  userId: text('user_id').primaryKey(),
  /** Language of the messages, from when they were turned on. */
  locale: text('locale').notNull(),
  /** The UTC day `sent` counts. */
  day: integer('day').notNull().default(0),
  sent: integer('sent').notNull().default(0),
  lastAt: integer('last_at').notNull().default(0),
});

/**
 * How searches and the games they led to ended, for the maintainer's numbers. Deliberately nameless: no user,
 * game or session id. Kept LOG_DAYS.
 */
export const matchmakingLog = sqliteTable(
  'matchmaking_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    at: integer('at').notNull(),
    kind: text('kind').$type<'search' | 'game'>().notNull(),
    /** SearchOutcome or GameEnding. */
    outcome: text('outcome').notNull(),
    /** Searches: how long it lasted. */
    waitMs: integer('wait_ms'),
  },
  (t) => [index('matchmaking_log_at').on(t.at)],
);
