import {
  type AchievementId,
  type CosmeticId,
  type CosmeticsView,
  cosmeticOf,
  DEFAULT_EQUIPPED,
  type EquippedCosmetics,
  ownedCosmetics,
  ownsCosmetic,
} from '@rok/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { UserError } from '../../i18n';
import type { TimeSource } from '../../sessions/time';
import { userCosmetics } from './schema';

export interface CosmeticsServiceDeps {
  db: Db;
  time: TimeSource;
  achievements: { evaluate(userId: string): unknown; unlocked(userId: string): Set<AchievementId> };
}

/** Owned and equipped cosmetics. Ownership is derived from the registry and achievements, never stored. */
export class CosmeticsService {
  private readonly deps: CosmeticsServiceDeps;

  constructor(deps: CosmeticsServiceDeps) {
    this.deps = deps;
  }

  mine(userId: string): CosmeticsView {
    return this.view(userId, this.unlocked(userId));
  }

  /** Whether the user owns one item. Free items need no lookup (sticker packs are checked on every sticker sent). */
  owns(userId: string, id: CosmeticId): boolean {
    const item = cosmeticOf(id);
    return item.source.type === 'free' || ownsCosmetic(item, this.deps.achievements.unlocked(userId));
  }

  /** Equips a piece set and a board together (the device's whole pick); a locked one is refused. */
  equip(userId: string, pick: EquippedCosmetics): CosmeticsView {
    const unlocked = this.unlocked(userId);
    if (!ownsCosmetic(cosmeticOf(pick.pieces), unlocked) || !ownsCosmetic(cosmeticOf(pick.board), unlocked))
      throw new UserError('FORBIDDEN', /*i18n*/ 'That one is still locked.');
    const row = { ...pick, updatedAt: this.deps.time.now() };
    this.deps.db
      .insert(userCosmetics)
      .values({ userId, ...row })
      .onConflictDoUpdate({ target: userCosmetics.userId, set: row })
      .run();
    return this.view(userId, unlocked);
  }

  /** Evaluates first, so a player's first look backfills what they already earned. */
  private unlocked(userId: string): Set<AchievementId> {
    this.deps.achievements.evaluate(userId);
    return this.deps.achievements.unlocked(userId);
  }

  private view(userId: string, unlocked: Set<AchievementId>): CosmeticsView {
    const owned = ownedCosmetics(unlocked);
    const row = this.deps.db.select().from(userCosmetics).where(eq(userCosmetics.userId, userId)).get();
    if (!row) return { owned, equipped: null };
    // An item stays equipped only while it's owned (a paid item could be refunded one day).
    return {
      owned,
      equipped: {
        pieces: owned.includes(row.pieces) ? row.pieces : DEFAULT_EQUIPPED.pieces,
        board: owned.includes(row.board) ? row.board : DEFAULT_EQUIPPED.board,
      },
    };
  }
}
