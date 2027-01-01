import type { RatingPool } from '@rok/shared';
import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** `serverId` of the overall ratings, which count rated games from everywhere. */
export const EVERYWHERE = '';

/** A player's public rating at one speed, overall and in each Discord server. The row is made by their first rated game there. */
export const playerRatings = sqliteTable(
  'player_ratings',
  {
    userId: text('user_id').notNull(),
    /** The Discord server it is for, counting only games played there; EVERYWHERE for the overall one. */
    serverId: text('server_id').notNull(),
    pool: text('pool').$type<RatingPool>().notNull(),
    rating: real('rating').notNull(),
    /** Glicko's rating deviation as of `updatedAt`; it grows again while the player is away. */
    sd: real('sd').notNull(),
    wins: integer('wins').notNull(),
    draws: integer('draws').notNull(),
    losses: integer('losses').notNull(),
    /** Highest rating since it settled. */
    peak: real('peak'),
    /** Different people they played at this speed here; the Everyone board wants BOARD_MIN_OPPONENTS. */
    opponents: integer('opponents').notNull().default(0),
    /** When their last rated game at this speed ended. */
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.serverId, t.pool] }), index('player_ratings_board').on(t.serverId, t.pool, t.rating)],
);

/** What each rated game did to each player: the graph, the "+12" after a game, and proof it was counted. */
export const ratingChanges = sqliteTable(
  'rating_changes',
  {
    gameId: text('game_id').notNull(),
    userId: text('user_id').notNull(),
    /** As in `player_ratings`: a game in a Discord server changes that server's rating and the overall one. */
    serverId: text('server_id').notNull(),
    pool: text('pool').$type<RatingPool>().notNull(),
    ratingBefore: real('rating_before').notNull(),
    sdBefore: real('sd_before').notNull(),
    ratingAfter: real('rating_after').notNull(),
    sdAfter: real('sd_after').notNull(),
    /** How much it counted (`repeatWeight`): below 1 once the same two people played several that day. */
    weight: real('weight').notNull().default(1),
    at: integer('at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.userId, t.serverId] }), index('rating_changes_user').on(t.userId, t.serverId, t.pool, t.at)],
);
