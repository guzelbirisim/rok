import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Where a Discord id Rok was used in points: a server, a group DM, a DM, `private` (a DM or group DM,
 * Discord didn't say which: an Activity's location only tells server channel or private channel) or
 * `unknown` (an id from before this table that no stored row could classify).
 */
export const COMMUNITY_KINDS = ['guild', 'group_dm', 'dm', 'private', 'unknown'] as const;
export type CommunityKind = (typeof COMMUNITY_KINDS)[number];

/** Where the stored name came from: the bot, a server's public preview, a group DM's own interaction, or nowhere. */
export const NAME_SOURCES = ['bot', 'preview', 'interaction', 'none'] as const;
export type NameSource = (typeof NAME_SOURCES)[number];

/**
 * The Discord servers and group chats Rok is used in, so the owner knows which communities play.
 * Server rows keep what the bot or the public preview tells (name, icon, approximate counts, preferred
 * language); group DMs what their interactions carry (name, member count); DMs only the id and kind.
 * Never member lists or user ids. A server Rok can no longer see keeps its last known name.
 */
export const discordCommunities = sqliteTable('discord_communities', {
  /** Server id, else the DM or group DM channel id (what `communityOf` returns for a Discord room). */
  id: text('id').primaryKey(),
  kind: text('kind').$type<CommunityKind>().notNull().default('unknown'),
  name: text('name'),
  nameSource: text('name_source').$type<NameSource>().notNull().default('none'),
  /** Server icon hash (cdn.discordapp.com/icons/{id}/{hash}.png). */
  icon: text('icon'),
  /** Approximate members (servers) or the people Discord listed in the group DM. */
  memberCount: integer('member_count'),
  /** Approximate members online (servers only). */
  presenceCount: integer('presence_count'),
  /** The server's preferred language as Discord sends it (`en-US`, `tr`). */
  locale: text('locale'),
  firstSeenAt: integer('first_seen_at').notNull(),
  lastSeenAt: integer('last_seen_at').notNull(),
  /** Last Discord lookup that got an answer (found or not); the next waits a day. */
  checkedAt: integer('checked_at'),
  /** When name and counts last came from Discord. */
  refreshedAt: integer('refreshed_at'),
});
