import type { TournamentFormat } from '@rok/shared';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** A clock as a game was set up; null for an untimed game or a mode without one. */
export interface PlayClock {
  initialMs: number;
  incrementMs: number;
}

/**
 * Something that happened in a community, as its Discord posts tell it. Players are user ids only:
 * names are looked up when a post is written, so they stay current and none are kept here.
 */
export type CommunityPlay =
  | {
      kind: 'game';
      mode: string;
      clock: PlayClock | null;
      /** Played in a tournament: counted in the summary, left out of the live card (the tournament line stands for it). */
      tournament: boolean;
      result: 'win' | 'draw';
      /** Ids on the winning teams (none when the computer won, or in a draw). */
      winners: string[];
      /** Everyone else who played. */
      others: string[];
      /** How it ended, the session's result reason ('checkmate', 'timeout'); absent on older plays. */
      reason?: string;
      /** The stored game, for modes that keep one board (the launch card draws its final position). */
      gameId?: string;
    }
  | {
      kind: 'tournament';
      event: 'started' | 'finished';
      format: TournamentFormat;
      name: string;
      /** Finished only: who came first, if anyone. */
      winnerId: string | null;
    };

/**
 * What a community played in the last few days (games, tournaments), for the launch card and the
 * next-day summary. `key` makes recording idempotent; rows older than a few days are pruned.
 */
export const communityPlays = sqliteTable(
  'community_plays',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    communityId: text('community_id').notNull(),
    /** Daily quest day number (UTC day), so summaries line up with the Daily quest's days. */
    day: integer('day').notNull(),
    key: text('key').notNull(),
    at: integer('at').notNull(),
    play: text('play', { mode: 'json' }).$type<CommunityPlay>().notNull(),
  },
  (t) => [uniqueIndex('community_plays_key').on(t.communityId, t.key), index('community_plays_day').on(t.communityId, t.day)],
);
