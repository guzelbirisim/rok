import type { PairingResult, PublicUser, TimeControl, TournamentFormat, TournamentStatus } from '@rok/shared';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const tournaments = sqliteTable(
  'tournaments',
  {
    id: text('id').primaryKey(),
    format: text('format').$type<TournamentFormat>().notNull(),
    name: text('name').notNull(),
    /** The room it was created in. */
    roomId: text('room_id').notNull(),
    guildId: text('guild_id'),
    /**
     * Where it's listed and who may join: `communityOf` the room it was created in. Null on rows from
     * before it was kept; those belong to their server, else their room (`communityOfTournament`).
     */
    communityId: text('community_id'),
    host: text('host', { mode: 'json' }).$type<PublicUser>().notNull(),
    timeControl: text('time_control', { mode: 'json' }).$type<TimeControl>().notNull(),
    /** Arena only. */
    durationMinutes: integer('duration_minutes'),
    status: text('status').$type<TournamentStatus>().notNull(),
    /** Arena with a start delay: when it starts by itself. */
    startsAt: integer('starts_at'),
    startedAt: integer('started_at'),
    /** Arena: no new pairings from here on. */
    endsAt: integer('ends_at'),
    endedAt: integer('ended_at'),
    /** Round robin: the round being played, 1-based; 0 before the start. */
    round: integer('round').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('tournaments_room').on(t.roomId, t.createdAt), index('tournaments_status').on(t.status)],
);

export const tournamentPlayers = sqliteTable(
  'tournament_players',
  {
    tournamentId: text('tournament_id').notNull(),
    userId: text('user_id').notNull(),
    user: text('user', { mode: 'json' }).$type<PublicUser>().notNull(),
    /** Join order (arena) or seed (round robin). */
    seed: integer('seed').notNull(),
    paused: integer('paused', { mode: 'boolean' }).notNull(),
    withdrawn: integer('withdrawn', { mode: 'boolean' }).notNull(),
    joinedAt: integer('joined_at').notNull(),
  },
  // The user index serves "running arenas this user plays in" when someone comes online.
  (t) => [primaryKey({ columns: [t.tournamentId, t.userId] }), index('tournament_players_user').on(t.userId, t.tournamentId)],
);

/** Who wants a Discord message before each Open Arena. */
export const arenaReminders = sqliteTable('arena_reminders', {
  userId: text('user_id').primaryKey(),
  /** Language of the message, from when it was turned on. */
  locale: text('locale').notNull(),
  /** The last arena they were told about. */
  remindedId: text('reminded_id'),
});

/** Where a Discord server wants each Open Arena's results (`/arena-results`). */
export const arenaChannels = sqliteTable('arena_channels', {
  guildId: text('guild_id').primaryKey(),
  channelId: text('channel_id').notNull(),
  /** Language of the posts: the server's when it was turned on. */
  locale: text('locale').notNull(),
  createdAt: integer('created_at').notNull(),
  /** The last arena posted there. */
  postedId: text('posted_id'),
});

/** One game of a tournament (or a round robin bye). Results are written once; later session events for it are ignored. */
export const tournamentPairings = sqliteTable(
  'tournament_pairings',
  {
    id: text('id').primaryKey(),
    tournamentId: text('tournament_id').notNull(),
    /** Round robin round, 1-based; 0 in an arena. */
    round: integer('round').notNull(),
    whiteId: text('white_id').notNull(),
    /** Null for a bye. */
    blackId: text('black_id'),
    /** The live session; replaced when an aborted round robin game is replayed. */
    sessionId: text('session_id'),
    result: text('result').$type<PairingResult>(),
    /** Decided by the tournament (withdrawal, forced round), not on the board. */
    forfeit: integer('forfeit', { mode: 'boolean' }).notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
  },
  (t) => [index('tournament_pairings_tournament').on(t.tournamentId), uniqueIndex('tournament_pairings_session').on(t.sessionId)],
);
