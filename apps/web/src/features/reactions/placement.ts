import type { ReactionArt, ReactionPlace } from '@rok/shared';

export type Edge = 'top' | 'right' | 'bottom' | 'left';

/** A point on the board's edge, `along` it from the top or left corner (0 to 1). */
export interface Spot {
  edge: Edge;
  along: number;
}

/**
 * How the board is drawn on this screen, in quarter turns from its own frame (White at the bottom, Red in
 * 4 Player Chess). Each turn brings the next army round to the bottom: 2 is an 8x8 board seen from Black.
 */
export type BoardTurns = 0 | 1 | 2 | 3;

/** How a reaction moves: a tomato splats, a sticker slaps on and stays, the other emotes float up. */
export type ReactionMotion = 'throw' | 'float' | 'sticker';
export const motionOf = (art: ReactionArt): ReactionMotion => (art.sticker ? 'sticker' : art.emote === 'tomato' ? 'throw' : 'float');

type Point = readonly [number, number];

/** A point of the board's own frame as this screen draws it (both 0 to 1, from the top left). */
export function toScreen([x, y]: Point, turns: BoardTurns): Point {
  let p: Point = [x, y];
  for (let i = 0; i < turns; i++) p = [p[1], 1 - p[0]];
  return p;
}

/** The other way: a point on this screen's board in the board's own frame, the same for every viewer. */
export function fromScreen([x, y]: Point, turns: BoardTurns): Point {
  let p: Point = [x, y];
  for (let i = 0; i < turns; i++) p = [1 - p[1], p[0]];
  return p;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** Keeps frame spots off the corners, where they would sit beside the board rather than on its frame. */
const clampAlong = (n: number) => Math.min(0.92, Math.max(0.08, n));

/**
 * Where a drop at `point` (relative to the board's box on this screen, any value) lands: on the board inside it,
 * otherwise on the frame at the nearest point.
 */
export function placeOf(point: Point, turns: BoardTurns): ReactionPlace {
  const inside = point.every((n) => n >= 0 && n <= 1);
  const [x, y] = fromScreen([clamp01(point[0]), clamp01(point[1])], turns);
  return { on: inside ? 'board' : 'frame', x, y };
}

/** The frame spot nearest to a point on this screen's board. */
export function nearestSpot([x, y]: Point): Spot {
  const gaps: [Edge, number, number][] = [
    ['left', x, y],
    ['right', 1 - x, y],
    ['top', y, x],
    ['bottom', 1 - y, x],
  ];
  const [edge, , along] = gaps.reduce((best, next) => (next[1] < best[1] ? next : best));
  return { edge, along: clampAlong(along) };
}

/** Where a reaction shows on this screen: a point on the board, or a spot on its frame. */
export type Landing = { on: 'board'; x: number; y: number } | { on: 'frame'; spot: Spot };

/**
 * This screen's landing for a reaction. Without a spot (a quick throw, a spectator's spot as a player sees it)
 * or without a known orientation (boards that can't be placed on), it takes `fallback`, the random frame spot
 * this screen picked when it arrived.
 */
export function landingOf(place: ReactionPlace | null, turns: BoardTurns | null, fallback: Spot): Landing {
  if (!place || turns === null) return { on: 'frame', spot: fallback };
  const [x, y] = toScreen([place.x, place.y], turns);
  return place.on === 'board' ? { on: 'board', x, y } : { on: 'frame', spot: nearestSpot([x, y]) };
}

/**
 * Which side of a reaction its sender's name lines up with: near the board's left or right edge it grows inward
 * (a long name centered there would run past the board and get cut), elsewhere it's centered (null).
 */
export function nameSide(landing: Landing): 'left' | 'right' | null {
  const across =
    landing.on === 'board' ? landing.x : landing.spot.edge === 'left' ? 0 : landing.spot.edge === 'right' ? 1 : landing.spot.along;
  return across < 0.25 ? 'left' : across > 0.75 ? 'right' : null;
}

const ALL_EDGES: readonly Edge[] = ['top', 'right', 'bottom', 'left'];
const SIDES: readonly Edge[] = ['left', 'right'];
const TRIES = 8;

function pointOf({ edge, along }: Spot): [number, number] {
  if (edge === 'top') return [along, 0];
  if (edge === 'bottom') return [along, 1];
  return [edge === 'left' ? 0 : 1, along];
}

/** A few random spots on the edge; keeps the one farthest from the reactions already showing. */
export function pickSpot(motion: ReactionMotion, taken: readonly Spot[], random: () => number = Math.random): Spot {
  const anywhere = motion !== 'float';
  const edges = anywhere ? ALL_EDGES : SIDES;
  // Floaters start low so they have room to rise; throws and stickers keep off the corners.
  const [from, to] = anywhere ? [0.15, 0.85] : [0.45, 0.88];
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
