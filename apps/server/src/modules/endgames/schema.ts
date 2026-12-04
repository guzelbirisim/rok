import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Tablebase answers for the rook endings, by EPD (the FEN without its move counters). */
export const tablebaseCache = sqliteTable('tablebase_cache', {
  epd: text('epd').primaryKey(),
  /** The trimmed answer: `TablebaseEntry` in tablebase.ts. */
  json: text('json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  fetchedAt: integer('fetched_at').notNull(),
});
