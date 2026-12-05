import type { GameMeta, GameOrigin, GameReplay, GameResult, GameSource, PlayerInfo, Termination, TimeControl } from '@rok/shared';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** Stored standard-board games: replays, review, sharing, stats. */
export const games = sqliteTable(
  'games',
  {
    id: text('id').primaryKey(),
    mode: text('mode').notNull(),
    origin: text('origin').$type<GameOrigin>().notNull(),
    white: text('white', { mode: 'json' }).$type<PlayerInfo>().notNull(),
    black: text('black', { mode: 'json' }).$type<PlayerInfo>().notNull(),
    timeControl: text('time_control', { mode: 'json' }).$type<TimeControl>(),
    initialFen: text('initial_fen').notNull(),
    /** Space-separated UCI moves. */
    moves: text('moves').notNull(),
    moveTimes: text('move_times', { mode: 'json' }).$type<number[]>(),
    result: text('result').$type<GameResult>(),
    termination: text('termination').$type<Termination>().notNull(),
    source: text('source', { mode: 'json' }).$type<GameSource>(),
    sessionId: text('session_id'),
    /** Which board of the session this record is (multi-board modes record one game per board). */
    sessionBoard: integer('session_board').notNull().default(0),
    guildId: text('guild_id'),
    /** Who saved a non-live game (computer, import); players may not be users. */
    ownerId: text('owner_id'),
    /** The saver's own id for a non-live game (games.save clientId), so a retried save is stored once. */
    clientId: text('client_id'),
    createdAt: integer('created_at').notNull(),
    endedAt: integer('ended_at').notNull(),
    /** Mode-specific facts (Chaos mutators); null for most games. */
    meta: text('meta', { mode: 'json' }).$type<GameMeta>(),
    /** The mode's replay data (Chaos, Bughouse, 4 Player Chess); null for standard games and older ones. */
    replay: text('replay', { mode: 'json' }).$type<GameReplay>(),
  },
  (t) => [
    index('games_ended_at').on(t.endedAt),
    index('games_owner').on(t.ownerId),
    // A live session's board is recorded once, even if its end is processed twice.
    uniqueIndex('games_session_board').on(t.sessionId, t.sessionBoard).where(sql`session_id is not null`),
    uniqueIndex('games_owner_client').on(t.ownerId, t.clientId).where(sql`client_id is not null`),
  ],
);

/** One row per user who played in (or owns) a game, so "my games" is a single indexed lookup. */
export const gameParticipants = sqliteTable(
  'game_participants',
  {
    gameId: text('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    endedAt: integer('ended_at').notNull(),
  },
  (t) => [index('game_participants_user').on(t.userId, t.endedAt, t.gameId)],
);
