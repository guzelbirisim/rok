import type { AchievementId } from './achievements';

/**
 * Cosmetics: piece sets and board themes a player can equip. Each viewer sees their own pick on every
 * board, never an opponent's. Ids are stored (equipped items, telemetry), so never rename one.
 *
 * How an item is owned:
 * - `free`: everyone has it.
 * - `achievement`: unlocked with that achievement.
 * - `paid`: reserved for items sold later (`sku` names the product). Nothing uses it yet, and nobody owns
 *   one until purchases exist, so adding a paid item now would only show it locked.
 */
export type CosmeticSource = { type: 'free' } | { type: 'achievement'; achievementId: AchievementId } | { type: 'paid'; sku: string };

/**
 * `effects`: capture effect packs (blasts sized by the piece taken, with their own sounds), played on your boards only.
 * `stickers`: sticker packs for reactions in a game (`STICKERS` in `reactions.ts`); every owned pack shows in the picker.
 * A pack of animated characters is a sticker pack too, so later ones can be earned or sold like any other.
 */
export type CosmeticKind = 'pieces' | 'board' | 'effects' | 'stickers';

export interface Cosmetic {
  id: string;
  kind: CosmeticKind;
  source: CosmeticSource;
}

const free = { type: 'free' } as const;
const unlock = (achievementId: AchievementId) => ({ type: 'achievement', achievementId }) as const;

/** The registry. Piece sets first, then boards, effect packs and sticker packs; the pickers show them in this order. */
export const COSMETICS = [
  { id: 'chessnut', kind: 'pieces', source: free },
  { id: 'classic', kind: 'pieces', source: free },
  { id: 'gold', kind: 'pieces', source: unlock('wins-10') },
  { id: 'glow', kind: 'pieces', source: unlock('modes-3') },
  { id: 'toy', kind: 'pieces', source: unlock('first-win') },
  { id: 'kiwen', kind: 'pieces', source: unlock('team-game') },
  { id: 'firi', kind: 'pieces', source: unlock('discord-friends') },
  { id: 'fantasy', kind: 'pieces', source: unlock('wins-50') },
  { id: 'grape', kind: 'board', source: free },
  { id: 'neon', kind: 'board', source: free },
  { id: 'mint', kind: 'board', source: free },
  // Walnut is drawn as wood grain now; the id stays, so whoever equipped it keeps it.
  { id: 'walnut', kind: 'board', source: unlock('school-unit') },
  { id: 'felt', kind: 'board', source: unlock('first-game') },
  { id: 'marble', kind: 'board', source: unlock('quest-win') },
  { id: 'ice', kind: 'board', source: unlock('simul-host') },
  { id: 'starfield', kind: 'board', source: unlock('school-done') },
  { id: 'ocean', kind: 'board', source: unlock('quest-streak-3') },
  { id: 'sunset', kind: 'board', source: unlock('tournament-win') },
  { id: 'arcadeBlast', kind: 'effects', source: { type: 'paid', sku: 'effects-arcade-blast' } },
  { id: 'rokCrew', kind: 'stickers', source: free },
  { id: 'rokStickers', kind: 'stickers', source: free },
  { id: 'chessStickers', kind: 'stickers', source: unlock('first-win') },
  { id: 'partyStickers', kind: 'stickers', source: unlock('chaos-survivor') },
] as const satisfies readonly Cosmetic[];

/** One registry entry, with its literal id and kind. */
export type CosmeticItem = (typeof COSMETICS)[number];
type Registry = CosmeticItem;
export type CosmeticId = Registry['id'];
export type PieceSetId = Extract<Registry, { kind: 'pieces' }>['id'];
export type BoardThemeCosmeticId = Extract<Registry, { kind: 'board' }>['id'];
export type EffectsPackId = Extract<Registry, { kind: 'effects' }>['id'];
export type StickerPackId = Extract<Registry, { kind: 'stickers' }>['id'];
/** A piece set or a board: the items the look picker shows. */
export type LookItem = Extract<Registry, { kind: 'pieces' | 'board' }>;
/** What an achievement can unlock: a piece set, a board or a sticker pack. */
export type RewardItem = Extract<Registry, { kind: 'pieces' | 'board' | 'stickers' }>;

export const COSMETIC_IDS = COSMETICS.map((c) => c.id) as CosmeticId[];
export const PIECE_SET_IDS = COSMETICS.flatMap((c) => (c.kind === 'pieces' ? [c.id] : [])) as PieceSetId[];
export const BOARD_COSMETIC_IDS = COSMETICS.flatMap((c) => (c.kind === 'board' ? [c.id] : [])) as BoardThemeCosmeticId[];
export const EFFECTS_PACK_IDS = COSMETICS.flatMap((c) => (c.kind === 'effects' ? [c.id] : [])) as EffectsPackId[];
export const STICKER_PACK_IDS = COSMETICS.flatMap((c) => (c.kind === 'stickers' ? [c.id] : [])) as StickerPackId[];

export interface EquippedCosmetics {
  pieces: PieceSetId;
  board: BoardThemeCosmeticId;
}

export const DEFAULT_EQUIPPED: EquippedCosmetics = { pieces: 'chessnut', board: 'grape' };

export function cosmeticOf(id: CosmeticId): Cosmetic {
  return COSMETICS.find((c) => c.id === id)!;
}

/** Whether someone with these achievements owns the item. */
export function ownsCosmetic(item: Cosmetic, unlocked: ReadonlySet<AchievementId>): boolean {
  switch (item.source.type) {
    case 'free':
      return true;
    case 'achievement':
      return unlocked.has(item.source.achievementId);
    case 'paid':
      return false;
  }
}

/** Every item someone with these achievements owns, in registry order. */
export function ownedCosmetics(unlocked: Iterable<AchievementId>): CosmeticId[] {
  const set = new Set(unlocked);
  return COSMETICS.filter((c) => ownsCosmetic(c, set)).map((c) => c.id);
}

/** The cosmetics an achievement unlocks (shown with its unlock): piece sets, boards and sticker packs; effect packs are sold, never earned. */
export function rewardsOf(achievementId: AchievementId): RewardItem[] {
  return COSMETICS.filter(
    (c): c is RewardItem => c.kind !== 'effects' && c.source.type === 'achievement' && c.source.achievementId === achievementId,
  );
}

/** What a player owns and has equipped (`cosmetics.mine`). */
export interface CosmeticsView {
  owned: CosmeticId[];
  /** Null until they first pick something: each device keeps its own pick until then. */
  equipped: EquippedCosmetics | null;
}
