import type { CSSProperties } from 'react';
import type { Arrow } from 'react-chessboard';

/** What a player drew on a board: right-click highlights by square, and arrows. Same gestures and looks as chess.com. */
export interface Drawing {
  highlights: Readonly<Record<string, string>>;
  arrows: readonly Arrow[];
}

export const NO_DRAWING: Drawing = { highlights: {}, arrows: [] };

export interface Modifiers {
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/** chess.com's colors by key held. Red and yellow trade places between squares and arrows, as they do there. */
export const HIGHLIGHT_COLORS = {
  default: 'rgb(235 97 80 / 0.8)',
  ctrl: 'rgb(255 170 0 / 0.8)',
  shift: 'rgb(172 206 89 / 0.8)',
  alt: 'rgb(82 176 220 / 0.8)',
} as const;
export const ARROW_COLORS = {
  default: 'rgb(255 170 0)',
  ctrl: 'rgb(248 85 63)',
  shift: 'rgb(159 207 63)',
  alt: 'rgb(72 193 249)',
} as const;
export const ARROW_OPACITY = 0.64;

/** The frame around the square a held piece is over: a twentieth of the square wide. */
export const HOVER_FRAME = 'rgb(255 255 255 / 0.65)';

/** Queued premoves tint both their squares red, like chess.com. */
export const PREMOVE_TINT = 'rgb(244 42 50 / 0.5)';
/** A premove that couldn't be played, flashed as it goes. */
export const DROPPED_TINT = 'rgb(244 42 50 / 0.8)';

// backgroundImage, not the background shorthand: squares already set backgroundColor, and mixing the two in one
// style object makes React warn and can drop the square color on rerender.
/** The dot on a square a picked up piece can go to, a third of the square wide. */
export const moveHint = (color: string): CSSProperties => ({
  backgroundImage: `radial-gradient(circle closest-side, ${color} 32.3%, transparent 33.3%)`,
});
/** The ring around a piece it can take, touching the square's edges. */
export const captureHint = (color: string): CSSProperties => ({
  backgroundImage: `radial-gradient(circle closest-side, transparent 82%, ${color} 83%, ${color} 99%, transparent 100%)`,
});

export function colorFor(colors: typeof HIGHLIGHT_COLORS | typeof ARROW_COLORS, keys: Modifiers): string {
  if (keys.altKey) return colors.alt;
  if (keys.shiftKey) return colors.shift;
  if (keys.ctrlKey) return colors.ctrl;
  return colors.default;
}

/** Highlighting a square again in the same color clears it; another color recolors it. */
export function toggleHighlight(drawing: Drawing, square: string, color: string): Drawing {
  const highlights = { ...drawing.highlights };
  if (highlights[square] === color) delete highlights[square];
  else highlights[square] = color;
  return { ...drawing, highlights };
}

/** Drawing an arrow again in the same color removes it; another color recolors it. */
export function toggleArrow(drawing: Drawing, arrow: Arrow): Drawing {
  const same = (a: Arrow) => a.startSquare === arrow.startSquare && a.endSquare === arrow.endSquare;
  const old = drawing.arrows.find(same);
  const others = drawing.arrows.filter((a) => !same(a));
  return { ...drawing, arrows: old?.color === arrow.color ? others : [...others, arrow] };
}

export interface Point {
  x: number;
  y: number;
}

// Measured in squares: the shaft starts clear of the piece and the head's tip sits on the target's center.
const START = 0.36;
const SHAFT = 0.11;
const HEAD = 0.26;
const HEAD_LENGTH = 0.36;

/**
 * The outline of an arrow between two square centers (1 unit = 1 square) as SVG polygon points. A knight's move
 * bends: two squares straight, then one to the side.
 */
export function arrowPoints(from: Point, to: Point): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const [ax, ay] = [Math.abs(dx), Math.abs(dy)];
  const knight = (ax === 1 && ay === 2) || (ax === 2 && ay === 1);
  // `along` is the way the arrow sets off; `side` is where a knight's move turns to.
  let along: Point;
  let side: Point;
  let outline: [number, number][];
  if (knight) {
    along = ax === 2 ? { x: dx / 2, y: 0 } : { x: 0, y: dy / 2 };
    side = ax === 2 ? { x: 0, y: dy } : { x: dx, y: 0 };
    outline = [
      [START, -SHAFT],
      [2 + SHAFT, -SHAFT],
      [2 + SHAFT, 1 - HEAD_LENGTH],
      [2 + HEAD, 1 - HEAD_LENGTH],
      [2, 1],
      [2 - HEAD, 1 - HEAD_LENGTH],
      [2 - SHAFT, 1 - HEAD_LENGTH],
      [2 - SHAFT, SHAFT],
      [START, SHAFT],
    ];
  } else {
    const length = Math.hypot(dx, dy);
    along = { x: dx / length, y: dy / length };
    side = { x: -along.y, y: along.x };
    const neck = length - HEAD_LENGTH;
    outline = [
      [START, -SHAFT],
      [neck, -SHAFT],
      [neck, -HEAD],
      [length, 0],
      [neck, HEAD],
      [neck, SHAFT],
      [START, SHAFT],
    ];
  }
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return outline.map(([a, s]) => `${round(from.x + a * along.x + s * side.x)},${round(from.y + a * along.y + s * side.y)}`).join(' ');
}
