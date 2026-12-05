import type { BoardThemeCosmeticId, PieceSetId } from '@rok/shared';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Equipped piece set and board per player, so every device shows the same pick. Only owned items get here. */
export const userCosmetics = sqliteTable('user_cosmetics', {
  userId: text('user_id').primaryKey(),
  pieces: text('pieces').$type<PieceSetId>().notNull(),
  board: text('board').$type<BoardThemeCosmeticId>().notNull(),
  updatedAt: integer('updated_at').notNull(),
});
