import { useEffect, useMemo, useState } from 'react';

/** EPD (FEN without move counters) -> [ECO code, name]. Built by apps/server/scripts/learn/build-openings.ts. */
export type OpeningBook = Record<string, readonly [string, string] | string[]>;

export interface Opening {
  eco: string;
  name: string;
  /** Number of half-moves into the game where the opening was last recognized. */
  ply: number;
}

export function epd(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/**
 * The deepest named opening reached in a game. `fens[i]` is the position after i half-moves
 * (fens[0] = start). Looks up every position, so transpositions are recognized too.
 */
export function findOpening(book: OpeningBook, fens: readonly string[]): Opening | null {
  for (let ply = fens.length - 1; ply >= 0; ply--) {
    const hit = book[epd(fens[ply]!)];
    if (hit?.[0] && hit[1]) return { eco: hit[0], name: hit[1], ply };
  }
  return null;
}

let loading: Promise<OpeningBook> | null = null;

/** Loads the opening list on demand (a separate ~450 KB chunk). */
export function loadOpenings(): Promise<OpeningBook> {
  loading ??= import('./openings.json').then((m) => m.default as OpeningBook);
  return loading;
}

/** Deepest opening for the given positions; null until the list has loaded or when nothing matches. */
export function useOpening(fens: readonly string[]): Opening | null {
  const [book, setBook] = useState<OpeningBook | null>(null);
  useEffect(() => {
    let active = true;
    void loadOpenings().then((b) => active && setBook(b));
    return () => {
      active = false;
    };
  }, []);
  return useMemo(() => (book ? findOpening(book, fens) : null), [book, fens]);
}
