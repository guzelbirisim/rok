import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';

/** Move classification names, matching the review's `Classification`. `null` means not analyzed yet. */
export type MoveQuality =
  | 'brilliant'
  | 'great'
  | 'tricky'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type TileKind = 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'pending';

export interface TileLook {
  kind: TileKind;
  /** Printed on the tile so color is never the only signal. */
  mark: '' | '·' | '?' | '??';
  /** Plain word for screen readers and the legend. */
  label: MessageDescriptor;
}

const LOOKS: Record<TileKind, TileLook> = {
  good: { kind: 'good', mark: '', label: msg`Good` },
  inaccuracy: { kind: 'inaccuracy', mark: '·', label: msg`Inaccuracy` },
  mistake: { kind: 'mistake', mark: '?', label: msg`Mistake` },
  blunder: { kind: 'blunder', mark: '??', label: msg`Blunder` },
  pending: { kind: 'pending', mark: '', label: msg`Not checked yet` },
};

/** How a move's tile looks: every non-error move is "good"; errors get a mark, and a miss counts as a mistake. */
export function tileLook(quality: MoveQuality | null): TileLook {
  if (quality === null) return LOOKS.pending;
  if (quality === 'miss') return LOOKS.mistake;
  if (quality === 'inaccuracy' || quality === 'mistake' || quality === 'blunder') return LOOKS[quality];
  return LOOKS.good;
}

/** Legend rows, in order of severity. */
export const TILE_LEGEND: readonly TileLook[] = [LOOKS.good, LOOKS.inaccuracy, LOOKS.mistake, LOOKS.blunder];
