import type { PublicUser } from '@chessdc/shared';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type DiscordUser, discordAvatarUrl } from '../../platform/discord';
import { users } from './schema';

/**
 * Same-origin avatar path (Discord Activities may only load images from the app's own origin).
 * `v` changes with the picture, so browsers can cache each version for good.
 */
export function avatarPath(row: Pick<typeof users.$inferSelect, 'id' | 'avatarUrl'>): string {
  const version = URL.parse(row.avatarUrl)?.pathname.split('/').pop() ?? '';
  return `/api/users/${encodeURIComponent(row.id)}/avatar?v=${encodeURIComponent(version)}`;
}

const toPublic = (row: typeof users.$inferSelect): PublicUser => ({ id: row.id, name: row.displayName, avatarUrl: avatarPath(row) });

export class UsersService {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  upsertFromDiscord(u: DiscordUser): PublicUser {
    const now = Date.now();
    const values = { id: u.id, username: u.username, displayName: u.global_name ?? u.username, avatarUrl: discordAvatarUrl(u) };
    const [row] = this.db
      .insert(users)
      .values({ ...values, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: users.id, set: { ...values, updatedAt: now } })
      .returning()
      .all();
    return toPublic(row!);
  }

  get(id: string): PublicUser | null {
    const row = this.db.select().from(users).where(eq(users.id, id)).get();
    return row ? toPublic(row) : null;
  }

  getMany(ids: readonly string[]): Map<string, PublicUser> {
    if (ids.length === 0) return new Map();
    const rows = this.db
      .select()
      .from(users)
      .where(inArray(users.id, [...ids]))
      .all();
    return new Map(rows.map((r) => [r.id, toPublic(r)]));
  }

  /** The Discord CDN URL behind a user's same-origin avatar path. */
  avatarSource(id: string): string | null {
    return this.db.select({ url: users.avatarUrl }).from(users).where(eq(users.id, id)).get()?.url ?? null;
  }
}
