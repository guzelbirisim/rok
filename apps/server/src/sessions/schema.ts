import type { SessionResult, SessionStatus } from '@rok/shared';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { ClockState } from './clocks';
import type { SeatAssignment } from './types';

/** How a session came to be; challenges let the challenger find the game their challenge started. */
export type SessionOrigin =
  | { kind: 'table' }
  | { kind: 'challenge'; challengeId: string }
  | { kind: 'rematch'; previousId: string }
  | { kind: 'external'; source: string }
  | { kind: 'tournament'; tournamentId: string };

/** `external` source of duels started by a Chaos Winner stays queue: the queue decides who plays next, so no rematch. */
export const WINNER_STAYS_SOURCE = 'winner-stays';
/** `external` source of games started by Find an opponent. */
export const MATCHMAKING_SOURCE = 'matchmaking';

export interface RematchState {
  requestedBy: string[];
  left: string[];
  nextSessionId: string | null;
}

/** A flag waiting for the winners' answer (modes with `keepPlaying`): every clock is stopped meanwhile. */
export interface FlagPending {
  /** Clock keys that ran out. */
  clocks: string[];
  /** Teams that win if the flag stands; any of their players may answer. */
  winners: string[];
  /** When the winners take the win by themselves. */
  decideBy: number;
}

/**
 * Started live sessions (tables wait in memory until they start). Active rows are resumed after a
 * restart; finished rows serve late watchers, rematches and results.
 */
export const gameSessions = sqliteTable(
  'game_sessions',
  {
    id: text('id').primaryKey(),
    mode: text('mode').notNull(),
    status: text('status').$type<SessionStatus>().notNull(),
    roomId: text('room_id'),
    guildId: text('guild_id'),
    hostId: text('host_id'),
    origin: text('origin', { mode: 'json' }).$type<SessionOrigin>().notNull(),
    config: text('config', { mode: 'json' }).$type<unknown>().notNull(),
    seats: text('seats', { mode: 'json' }).$type<SeatAssignment[]>().notNull(),
    state: text('state', { mode: 'json' }).$type<unknown>().notNull(),
    clocks: text('clocks', { mode: 'json' }).$type<ClockState>(),
    rev: integer('rev').notNull(),
    /** Seats already handed to the mode as abandoned, so a restart doesn't abandon them twice. */
    abandoned: text('abandoned', { mode: 'json' }).$type<string[]>().notNull(),
    result: text('result', { mode: 'json' }).$type<SessionResult>(),
    rematch: text('rematch', { mode: 'json' }).$type<RematchState>().notNull(),
    gameIds: text('game_ids', { mode: 'json' }).$type<string[]>().notNull(),
    flagPending: text('flag_pending', { mode: 'json' }).$type<FlagPending>(),
    createdAt: integer('created_at').notNull(),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    /** Last time the row was written; downtime after it (or the last heartbeat, if later) isn't charged to anyone's clock. */
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('game_sessions_status').on(t.status), index('game_sessions_room').on(t.roomId, t.status)],
);

/**
 * One row, rewritten every few seconds while the server runs: after a crash the downtime starts at
 * the last beat, so the next start refunds exactly the time the server was gone.
 */
export const sessionHeartbeat = sqliteTable('session_heartbeat', {
  id: integer('id').primaryKey(),
  at: integer('at').notNull(),
  /** Games frozen after a restart at that beat: nobody played them, so their time since their own row counts as downtime. */
  frozen: text('frozen', { mode: 'json' }).$type<string[]>().notNull(),
});
