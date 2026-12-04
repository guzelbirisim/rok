import type { PuzzleOutcome } from '@rok/shared';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Puzzles a player finished (library ids, or own-game puzzle ids), so `next` never repeats one. */
export const puzzleSeen = sqliteTable(
  'puzzle_seen',
  {
    userId: text('user_id').notNull(),
    puzzleId: text('puzzle_id').notNull(),
    outcome: text('outcome').$type<PuzzleOutcome>().notNull(),
    at: integer('at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.puzzleId] }), index('puzzle_seen_user_at').on(t.userId, t.at)],
);
