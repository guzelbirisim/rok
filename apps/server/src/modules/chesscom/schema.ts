import { integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Verified chess.com accounts: one per user, and one user per account. */
export const chesscomLinks = sqliteTable(
  'chesscom_links',
  {
    userId: text('user_id').primaryKey(),
    /** As shown on chess.com (case preserved). */
    username: text('username').notNull(),
    /** Lowercased username; chess.com names are case-insensitive. */
    usernameKey: text('username_key').notNull(),
    linkedAt: integer('linked_at').notNull(),
  },
  (t) => [uniqueIndex('chesscom_links_username').on(t.usernameKey)],
);

/** chess.com games a user imported, so importing the same game twice returns the first copy. */
export const chesscomImports = sqliteTable(
  'chesscom_imports',
  {
    userId: text('user_id').notNull(),
    url: text('url').notNull(),
    gameId: text('game_id').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.url] })],
);
