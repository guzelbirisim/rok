import type { ReportReason } from '@rok/shared';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** `userId` never gets paired with, or challenged by, `blockedId` (and the other way around). */
export const playerBlocks = sqliteTable(
  'player_blocks',
  {
    userId: text('user_id').notNull(),
    blockedId: text('blocked_id').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.blockedId] }), index('player_blocks_blocked').on(t.blockedId)],
);

export const playerReports = sqliteTable(
  'player_reports',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    reporterId: text('reporter_id').notNull(),
    reportedId: text('reported_id').notNull(),
    gameId: text('game_id'),
    reason: text('reason').$type<ReportReason>().notNull(),
    createdAt: integer('created_at').notNull(),
    /** When a maintainer dealt with it; null while it's open. */
    closedAt: integer('closed_at'),
  },
  (t) => [index('player_reports_reported').on(t.reportedId, t.closedAt)],
);

/** What a maintainer pointed out to a player instead of suspending them. */
export const playerWarnings = sqliteTable(
  'player_warnings',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id').notNull(),
    reason: text('reason').$type<ReportReason>().notNull(),
    /** The maintainer who sent it. */
    byId: text('by_id').notNull(),
    createdAt: integer('created_at').notNull(),
    /** When the player read it. */
    seenAt: integer('seen_at'),
  },
  (t) => [index('player_warnings_user').on(t.userId, t.seenAt)],
);

/** Kept out of games with strangers: Find an opponent, the Open Arena, challenges across rooms and the Everyone board. */
export const playerSuspensions = sqliteTable('player_suspensions', {
  userId: text('user_id').primaryKey(),
  /** Null: until lifted. */
  until: integer('until'),
  reason: text('reason').$type<ReportReason>().notNull(),
  /** The maintainer who set it. */
  byId: text('by_id').notNull(),
  createdAt: integer('created_at').notNull(),
});

/** Things maintainers turn on and off while Rok runs. A missing row means on. */
export const featureSwitches = sqliteTable('feature_switches', {
  id: text('id').$type<'matchmaking'>().primaryKey(),
  on: integer('on', { mode: 'boolean' }).notNull(),
  updatedAt: integer('updated_at').notNull(),
});
