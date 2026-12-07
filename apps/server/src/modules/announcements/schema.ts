import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Changelog entries the server has posted to the community server's #announcements. A row is written before the
 * post goes out, so a release is announced at most once even when the server dies mid-post.
 */
export const releaseAnnouncements = sqliteTable('release_announcements', {
  /** The changelog entry's id (`2026-12-06.2`). */
  id: text('id').primaryKey(),
  announcedAt: integer('announced_at').notNull(),
  /** The Discord message, once Discord took it; null if the server stopped before it heard back. */
  messageId: text('message_id'),
});
