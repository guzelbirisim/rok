import type { OpeningColor } from '@rok/shared';
import { positionsOf } from './lines';

/** Pure repertoire helpers: which positions a line asks about, cutting a game to its book part, deviations. */

/** Most own moves a line taken from a game keeps (spec: up to the first non-book or 12th own move). */
export const MAX_OWN_MOVES = 12;

export const ownTurn = (color: OpeningColor, ply: number) => ply % 2 === (color === 'white' ? 0 : 1);

export interface LineCard {
  ply: number;
  /** Position before the player's move. */
  epd: string;
  fen: string;
  uci: string;
  san: string;
}

/** The cards a line creates: one per own move. Throws on an illegal move. */
export function lineCards(moves: readonly string[], color: OpeningColor): LineCard[] {
  const { epds, fens, sans } = positionsOf(moves);
  if (sans.length !== moves.length) throw new Error('Illegal move in the line');
  const cards: LineCard[] = [];
  for (let ply = 0; ply < moves.length; ply++) {
    if (ownTurn(color, ply))
      cards.push({ ply, epd: epds[ply] as string, fen: fens[ply] as string, uci: moves[ply] as string, san: sans[ply] as string });
  }
  return cards;
}

/**
 * The part of a game worth keeping as a line: moves while the game follows a named opening line (`inBook`
 * gets the moves so far), at most 12 own moves, ending with an own move (a trailing opponent move asks nothing).
 */
export function bookPart(moves: readonly string[], color: OpeningColor, inBook: (moves: readonly string[]) => boolean): string[] {
  const kept: string[] = [];
  let own = 0;
  for (const [ply, move] of moves.entries()) {
    if (ownTurn(color, ply) && ++own > MAX_OWN_MOVES) break;
    if (!inBook([...kept, move])) break;
    kept.push(move);
  }
  while (kept.length > 0 && !ownTurn(color, kept.length - 1)) kept.pop();
  return kept;
}

export type Deviation =
  /** The player played something else in a position their repertoire covers. */
  | { kind: 'left-line'; ply: number; epd: string; expected: string }
  /** The opponent played a move the repertoire has no answer to; `fen` is the position to answer. */
  | { kind: 'uncovered'; ply: number; epd: string; fen: string };

/** A color's repertoire as positions: own positions to accepted moves, opponent positions to the replies the lines expect. */
export interface RepertoireTree {
  cards: Map<string, string[]>;
  replies: Map<string, string[]>;
}

export function repertoireTree(lines: readonly (readonly string[])[], color: OpeningColor): RepertoireTree {
  const tree: RepertoireTree = { cards: new Map(), replies: new Map() };
  for (const moves of lines) {
    const { epds } = positionsOf(moves);
    for (let ply = 0; ply < epds.length - 1; ply++) {
      const map = ownTurn(color, ply) ? tree.cards : tree.replies;
      const epd = epds[ply] as string;
      const known = map.get(epd) ?? [];
      const move = moves[ply] as string;
      if (!known.includes(move)) map.set(epd, [...known, move]);
    }
  }
  return tree;
}

/**
 * Where a game first left the player's repertoire, within the first 12 own moves. A game that simply runs
 * past the end of a line has not left it; only a different own move ('left-line') or an opponent move the
 * lines don't expect, landing on a position without a card ('uncovered'), count.
 */
export function findDeviation(moves: readonly string[], color: OpeningColor, tree: RepertoireTree): Deviation | null {
  const { epds, fens } = positionsOf(moves, MAX_OWN_MOVES * 2);
  for (let ply = 0; ply < epds.length - 1; ply++) {
    const epd = epds[ply] as string;
    const move = moves[ply] as string;
    if (ownTurn(color, ply)) {
      const accepted = tree.cards.get(epd);
      if (!accepted) return null;
      if (!accepted.includes(move)) return { kind: 'left-line', ply, epd, expected: accepted[0] as string };
      continue;
    }
    const expected = tree.replies.get(epd);
    if (!expected) return null;
    const next = epds[ply + 1] as string;
    // A transposition back into the repertoire still counts as covered.
    if (!expected.includes(move) && !tree.cards.has(next) && ply + 1 < epds.length - 1)
      return { kind: 'uncovered', ply: ply + 1, epd: next, fen: fens[ply + 1] as string };
  }
  return null;
}
