import type { ReactionEmote } from '@rok/shared';

export type Edge = 'top' | 'right' | 'bottom' | 'left';

/**
 * Where a reaction shows: a point on the board's edge, `along` it from the top or left corner (0 to 1).
 * Picked on each screen at random, never sent: a reaction can't point at a square.
 */
export interface Spot {
  edge: Edge;
  along: number;
}

/** A tomato splats on any edge; the rest rise from low on the left or right edge. */
export const isThrow = (emote: ReactionEmote) => emote === 'tomato';

const ALL_EDGES: readonly Edge[] = ['top', 'right', 'bottom', 'left'];
const SIDES: readonly Edge[] = ['left', 'right'];
const TRIES = 8;

function pointOf({ edge, along }: Spot): [number, number] {
  if (edge === 'top') return [along, 0];
  if (edge === 'bottom') return [along, 1];
  return [edge === 'left' ? 0 : 1, along];
}

/** A few random spots on the edge; keeps the one farthest from the reactions already showing. */
export function pickSpot(emote: ReactionEmote, taken: readonly Spot[], random: () => number = Math.random): Spot {
  const thrown = isThrow(emote);
  const edges = thrown ? ALL_EDGES : SIDES;
  // Floaters start low so they have room to rise; throws keep off the corners.
  const [from, to] = thrown ? [0.15, 0.85] : [0.45, 0.88];
  let best: Spot | null = null;
  let bestGap = -1;
  for (let i = 0; i < TRIES; i++) {
    const spot: Spot = { edge: edges[Math.floor(random() * edges.length)] ?? edges[0]!, along: from + random() * (to - from) };
    const [x, y] = pointOf(spot);
    const gap = Math.min(...taken.map((s) => Math.hypot(pointOf(s)[0] - x, pointOf(s)[1] - y)), Number.POSITIVE_INFINITY);
    if (gap > bestGap) {
      best = spot;
      bestGap = gap;
    }
    if (taken.length === 0) break;
  }
  return best!;
}
