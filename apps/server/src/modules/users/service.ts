import { createHash } from 'node:crypto';
import { FRIEND_PREFIX_CHARS, type PlayerPrefs, type PublicUser, type SetPrefsInput } from '@rok/shared';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { type DiscordUser, discordAvatarUrl } from '../../platform/discord';
import { playerPrefs, users } from './schema';

type StoredPrefs = Omit<PlayerPrefs, 'canPickLevel'>;
const NO_PREFS: StoredPrefs = { startLevel: null, hideFromBoard: false, hideOnline: false, noInvites: false };

const prefixOf = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, FRIEND_PREFIX_CHARS);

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
  /** Player ids by hash prefix, for the friends lookup; made on the first one. */
  private byPrefix: Map<string, Set<string>> | null = null;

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
    if (this.byPrefix) this.index(this.byPrefix, u.id);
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

  /** Everyone who plays Rok behind these hash prefixes: a few strangers among them, which the page sorts out. */
  idsByPrefix(prefixes: readonly string[]): string[] {
    if (!this.byPrefix) {
      this.byPrefix = new Map();
      for (const { id } of this.db.select({ id: users.id }).from(users).all()) this.index(this.byPrefix, id);
    }
    const index = this.byPrefix;
    return [...new Set(prefixes)].flatMap((p) => [...(index.get(p) ?? [])]);
  }

  private index(map: Map<string, Set<string>>, id: string): void {
    const prefix = prefixOf(id);
    const ids = map.get(prefix);
    if (ids) ids.add(id);
    else map.set(prefix, new Set([id]));
  }

  prefs(userId: string): StoredPrefs {
    const row = this.db.select().from(playerPrefs).where(eq(playerPrefs.userId, userId)).get();
    if (!row) return NO_PREFS;
    const { userId: _, ...prefs } = row;
    return prefs;
  }

  setPrefs(userId: string, patch: SetPrefsInput): void {
    if (Object.keys(patch).length === 0) return;
    this.db
      .insert(playerPrefs)
      .values({ userId, ...patch })
      .onConflictDoUpdate({ target: playerPrefs.userId, set: patch })
      .run();
  }

  /** Which of these people don't want to be seen online, or challenged by people outside their room. */
  prefsOfMany(ids: readonly string[]): Map<string, StoredPrefs> {
    if (ids.length === 0) return new Map();
    const rows = this.db
      .select()
      .from(playerPrefs)
      .where(inArray(playerPrefs.userId, [...ids]))
      .all();
    return new Map(rows.map(({ userId, ...prefs }) => [userId, prefs]));
  }

  /** Everyone who chose to stay off the leaderboards. */
  hiddenFromBoards(): string[] {
    return this.db
      .select({ id: playerPrefs.userId })
      .from(playerPrefs)
      .where(eq(playerPrefs.hideFromBoard, true))
      .all()
      .map((r) => r.id);
  }

  /** The Discord CDN URL behind a user's same-origin avatar path. */
  avatarSource(id: string): string | null {
    return this.db.select({ url: users.avatarUrl }).from(users).where(eq(users.id, id)).get()?.url ?? null;
  }
}
