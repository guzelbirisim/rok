/** Move classification names, matching the review's `Classification`. `null` means not analyzed yet. */
export type MoveQuality = 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book' | 'inaccuracy' | 'mistake' | 'blunder';

export type TileKind = 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'pending';

export interface TileLook {
  kind: TileKind;
  /** Printed on the tile so color is never the only signal. */
  mark: '' | '·' | '?' | '✕';
  /** Plain word for screen readers and the legend. */
  label: string;
}

const LOOKS: Record<TileKind, TileLook> = {
  good: { kind: 'good', mark: '', label: 'Good' },
  inaccuracy: { kind: 'inaccuracy', mark: '·', label: 'Inaccuracy' },
  mistake: { kind: 'mistake', mark: '?', label: 'Mistake' },
  blunder: { kind: 'blunder', mark: '✕', label: 'Blunder' },
  pending: { kind: 'pending', mark: '', label: 'Not checked yet' },
};

/** How a move's tile looks: every non-error move is "good"; errors get a mark. */
export function tileLook(quality: MoveQuality | null): TileLook {
  if (quality === null) return LOOKS.pending;
  if (quality === 'inaccuracy' || quality === 'mistake' || quality === 'blunder') return LOOKS[quality];
  return LOOKS.good;
}

/** Legend rows, in order of severity. */
export const TILE_LEGEND: readonly TileLook[] = [LOOKS.good, LOOKS.inaccuracy, LOOKS.mistake, LOOKS.blunder];
