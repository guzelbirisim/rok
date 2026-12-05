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
    /** The once-per-quest safety net caught a losing move (the player got to pick again); caps the stars at 2. */
    safetyNetUsed: integer('safety_net_used', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day] }),
    index('daily_attempts_day').on(t.day, t.status),
    index('daily_attempts_user_status').on(t.userId, t.status),
  ],
);

/**
 * Discord communities a user has opened the daily from: servers for per-server leaderboards, and DM or
 * group DM channels (by channel id) for their cards. `guildId` holds either.
 */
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
 * Bot-era "who's playing" messages (one per server per day, posted by the bot). Nothing writes here
 * any more; it is kept so a server whose last card came from the bot still gets its next-day summary.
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

/**
 * The "who's playing" card: a follow-up message of someone's launch of Rok in a community (a server,
 * else the DM or group DM channel, see `communityOf`). Discord lets the app edit it only with that
 * launch's interaction token, for 15 minutes; `token` is cleared once it ran out or the message is
 * gone, and the community's next launch posts a new card.
 */
export const dailyCards = sqliteTable(
  'daily_cards',
  {
    communityId: text('community_id').notNull(),
    messageId: text('message_id').notNull(),
    day: integer('day').notNull(),
    token: text('token'),
    /** Edits stop here, a little before Discord's 15 minutes run out. */
    expiresAt: integer('expires_at').notNull(),
    /** Who is named first on the card. */
    leadUserId: text('lead_user_id').notNull(),
    /** Language of the card's text (the launch's channel language); null on cards from before languages. */
    locale: text('locale'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.communityId, t.messageId] }), index('daily_cards_day').on(t.communityId, t.day)],
);

/**
 * Next-day summaries, one per community per day. The row is claimed before posting, so two launches
 * at once never both post; a failed post gives the claim back for the next launch.
 */
export const dailySummaries = sqliteTable(
  'daily_summaries',
  {
    communityId: text('community_id').notNull(),
    /** The day summarized (yesterday when it was posted). */
    day: integer('day').notNull(),
    messageId: text('message_id'),
    postedAt: integer('posted_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.communityId, t.day] })],
);
