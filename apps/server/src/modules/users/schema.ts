import type { StartLevel } from '@rok/shared';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/** What a player chose about their start and how others see and reach them. No row: nothing chosen. */
export const playerPrefs = sqliteTable('player_prefs', {
  userId: text('user_id').primaryKey(),
  startLevel: text('start_level').$type<StartLevel>(),
  hideFromBoard: integer('hide_from_board', { mode: 'boolean' }).notNull().default(false),
  hideOnline: integer('hide_online', { mode: 'boolean' }).notNull().default(false),
  noInvites: integer('no_invites', { mode: 'boolean' }).notNull().default(false),
});
