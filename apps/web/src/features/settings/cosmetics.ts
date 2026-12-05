import {
  type AchievementId,
  type BoardThemeCosmeticId,
  COSMETICS,
  type CosmeticId,
  type CosmeticKind,
  type CosmeticsView,
  DEFAULT_EQUIPPED,
  type EquippedCosmetics,
  type PieceSetId,
} from '@rok/shared';
import type { BoardThemeId } from '@/boards/themes';
import type { PieceSet } from '@/stores/settings';

// The boards draw exactly the registry's items: a new cosmetic needs its art (pieces.tsx, themes.ts) and vice versa.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const artMatchesRegistry: Same<PieceSet, PieceSetId> & Same<BoardThemeId, BoardThemeCosmeticId> = true;
void artMatchesRegistry;

type IdOf<K extends CosmeticKind> = K extends 'pieces' ? PieceSetId : BoardThemeCosmeticId;

export interface PickerItem<K extends CosmeticKind> {
  id: IdOf<K>;
  locked: boolean;
  /** The achievement that unlocks it; null for free items (and paid ones, which nobody sells yet). */
  unlockBy: AchievementId | null;
}

/** One picker row: every item of the kind, locked ones included. Signed out (`owned` null) only free items are open. */
export function pickerItems<K extends CosmeticKind>(kind: K, owned: readonly CosmeticId[] | null): PickerItem<K>[] {
  return COSMETICS.filter((c) => c.kind === kind).map((c) => ({
    id: c.id as IdOf<K>,
    locked: owned ? !owned.includes(c.id) : c.source.type !== 'free',
    unlockBy: c.source.type === 'achievement' ? c.source.achievementId : null,
  }));
}

/**
 * The look this device should show. Signed in, the account's pick wins; before the first pick (`equipped` null)
 * the device keeps its own, as long as it's owned. Signed out (`mine` null), only free items stay.
 */
export function syncedLook(local: EquippedCosmetics, mine: CosmeticsView | null): EquippedCosmetics {
  if (mine?.equipped) return mine.equipped;
  const open = (id: CosmeticId) => (mine ? mine.owned.includes(id) : COSMETICS.some((c) => c.id === id && c.source.type === 'free'));
  return {
    pieces: open(local.pieces) ? local.pieces : DEFAULT_EQUIPPED.pieces,
    board: open(local.board) ? local.board : DEFAULT_EQUIPPED.board,
  };
}
