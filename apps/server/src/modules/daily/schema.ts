import type { Color, DailyEnding, DailyStatus, Termination } from '@rok/shared';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** One row per user per daily challenge they started. */
export const dailyAttempts = sqliteTable(
  'daily_attempts',
  {
    userId: text('user_id').notNull(),
    /** Daily number the attempt counts for (the day it was started). */
    day: integer('day').notNull(),
    /** Seed position id (source puzzle). */
    positionId: text('position_id').notNull(),
    initialFen: text('initial_fen').notNull(),
    color: text('color').$type<Color>().notNull(),
    level: integer('level').notNull(),
    /** Space-separated UCI moves, both sides. */
    moves: text('moves').notNull(),
    /** Milliseconds per move, parallel to `moves`: the player's thinking time or the computer's search time. */
    moveTimes: text('move_times', { mode: 'json' }).$type<number[]>().notNull(),
    status: text('status').$type<DailyStatus>().notNull(),
    ending: text('ending').$type<DailyEnding>(),
    termination: text('termination').$type<Termination>(),
    playerMoves: integer('player_moves').notNull(),
    /** Sum of the player's thinking times. */
    timeMs: integer('time_ms').notNull(),
    /** When it last became the player's turn; their next move's time counts from here. */
    turnStartedAt: integer('turn_started_at').notNull(),
    /** Computer turns in a row it judged lost (resigns at DAILY_RESIGN_TURNS). */
    losingTurns: integer('losing_turns').notNull(),
    gameId: text('game_id'),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    /**
     * Space-separated move labels (`MoveQuality`), one per player move, set by the background
     * quality check after the attempt ends. Null while playing and until that check is done.
     */
    quality: text('quality'),
    /** The computer's last resign-check score, centipawns from its side (mates as +-10000). Null before its first look. */
    botCp: integer('bot_cp'),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day] }),
    index('daily_attempts_day').on(t.day, t.status),
    index('daily_attempts_user_status').on(t.userId, t.status),
  ],
);

/** Discord servers a user has opened the daily from, for per-server leaderboards. */
export const dailyGuildMembers = sqliteTable(
  'daily_guild_members',
  {
    guildId: text('guild_id').notNull(),
    userId: text('user_id').notNull(),
    seenAt: integer('seen_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.guildId, t.userId] })],
);

/**
 * The bot's "who's playing" message for one day in one Discord server, in the channel where that
 * day's first player started (or, if the bot can't post there, the next channel someone plays from).
 * `messageId` is null once the message was deleted (the next change posts a new one); the next day's
 * summary is posted once, in the card's channel.
 */
export const dailyChannelCards = sqliteTable(
  'daily_channel_cards',
  {
    day: integer('day').notNull(),
    channelId: text('channel_id').notNull(),
    guildId: text('guild_id').notNull(),
    messageId: text('message_id'),
    summaryPostedAt: integer('summary_posted_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.channelId] }), uniqueIndex('daily_channel_cards_guild').on(t.day, t.guildId)],
);
