import type { AchievementId } from '@rok/shared';
import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Unlocked achievements, one row each; never deleted. */
export const userAchievements = sqliteTable(
  'user_achievements',
  {
    userId: text('user_id').notNull(),
    achievementId: text('achievement_id').$type<AchievementId>().notNull(),
    unlockedAt: integer('unlocked_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementId] })],
);

/**
 * Running counts from finished live games (the facts that only games give), kept per player so a game's
 * end adds to them instead of rereading every session. The row is created by the one-time backfill from
 * stored sessions and tournaments; until it exists the player has not been evaluated yet.
 */
export const achievementStats = sqliteTable('achievement_stats', {
  userId: text('user_id').primaryKey(),
  games: integer('games').notNull(),
  wins: integer('wins').notNull(),
  /** Mode families won in (see `modeFamily`). */
  winModes: text('win_modes', { mode: 'json' }).$type<string[]>().notNull(),
  teamGames: integer('team_games').notNull(),
  chaosSurvived: integer('chaos_survived').notNull(),
  discordGames: integer('discord_games').notNull(),
  simulsHosted: integer('simuls_hosted').notNull(),
  tournamentWins: integer('tournament_wins').notNull(),
  /** When the backfill read the stored sessions: a game that ended by then is already counted. */
  backfilledAt: integer('backfilled_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});
