import type { Color, DailyEnding, DailyStatus, QuestStars, Termination } from '@rok/shared';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const runColumns = {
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
  gameId: text('game_id'),
  startedAt: integer('started_at').notNull(),
  endedAt: integer('ended_at'),
  /**
   * Space-separated move labels (`MoveQuality`), one per player move, set by the background
   * quality check after the attempt ends. Null while playing and until that check is done.
   */
  quality: text('quality'),
  /** The player's average move accuracy, rounded; set with `quality`. */
  accuracy: integer('accuracy'),
  /** Set when the run ends: 0 for a miss; a win gets them with `quality`. */
  stars: integer('stars').$type<QuestStars>(),
  /** The computer's winning chances (0-100, space-separated) at the start and after each player move; set with `quality`. */
  botHealth: text('bot_health'),
};

/** One row per user per daily challenge they started: the run that counts. */
export const dailyAttempts = sqliteTable('daily_attempts', runColumns, (t) => [
  primaryKey({ columns: [t.userId, t.day] }),
  index('daily_attempts_day').on(t.day, t.status),
  index('daily_attempts_user_status').on(t.userId, t.status),
]);

/**
 * Practice runs: a quest played again after the run that counts. In a table of their own, so boards,
 * streaks, achievements and Discord posts never see them.
 */
export const dailyPractice = sqliteTable('daily_practice', runColumns, (t) => [primaryKey({ columns: [t.userId, t.day, t.startedAt] })]);

export type RunRow = typeof dailyAttempts.$inferSelect;

/** The table a run is in. Both have the same columns, so queries are typed as if on `dailyAttempts`. */
export function runTable(practice: boolean): typeof dailyAttempts {
  return practice ? (dailyPractice as unknown as typeof dailyAttempts) : dailyAttempts;
}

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
 * The play message ("Alice and 2 others played the Daily quest"): a follow-up message of someone's
 * launch of Rok in a community (a server, else the DM or group DM channel, see `communityOf`). Discord
 * lets the app edit it only with that launch's interaction token, for 15 minutes; `token` is cleared
 * once it ran out or the message is gone, and whoever starts the quest after that gets a new message.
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
    /** Who is named first. */
    leadUserId: text('lead_user_id').notNull(),
    /** Everyone the message counts, in the order they started; null on cards from before play messages. */
    playerIds: text('player_ids', { mode: 'json' }).$type<string[]>(),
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

/** Players who asked for a Discord message before their streak ends. */
export const dailyReminders = sqliteTable('daily_reminders', {
  userId: text('user_id').primaryKey(),
  /** The language they turned it on in. */
  locale: text('locale').notNull(),
  /** The last day a reminder went out, so a restart never sends a second one. */
  remindedDay: integer('reminded_day').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});
