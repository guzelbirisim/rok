import fs from 'node:fs';
import zlib from 'node:zlib';
import type { LibraryPuzzle, PuzzleTheme } from '@rok/shared';

export const LIBRARY_URL = new URL('./content/data/puzzles.json.gz', import.meta.url);

/** Rows as written by scripts/learn/build-puzzles.ts: `[id, fen, moves, rating, themes]`. */
type LibraryRow = [string, string, string, number, string];

/** Reads the committed library file. */
export function readLibraryFile(url: URL = LIBRARY_URL): LibraryPuzzle[] {
  const file = JSON.parse(zlib.gunzipSync(fs.readFileSync(url)).toString('utf8')) as { puzzles: LibraryRow[] };
  return file.puzzles.map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(' '), rating, themes: themes.split(' ') }));
}

/** Rating-sorted puzzles per theme (and `mix` for all of them), plus lookup by id. */
export class PuzzleIndex {
  readonly byId = new Map<string, LibraryPuzzle>();
  private readonly byTheme = new Map<string, LibraryPuzzle[]>();

  constructor(puzzles: readonly LibraryPuzzle[]) {
    const sorted = [...puzzles].sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1));
    this.byTheme.set('mix', sorted);
    for (const p of sorted) {
      this.byId.set(p.id, p);
      for (const theme of p.themes) {
        let list = this.byTheme.get(theme);
        if (!list) {
          list = [];
          this.byTheme.set(theme, list);
        }
        list.push(p);
      }
    }
  }

  /** Puzzles of `theme` rated from `min` to `max` inclusive, by rating. */
  range(theme: PuzzleTheme | string, min: number, max: number): LibraryPuzzle[] {
    const list = this.byTheme.get(theme) ?? [];
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid]!.rating < min) lo = mid + 1;
      else hi = mid;
    }
    const out: LibraryPuzzle[] = [];
    for (let i = lo; i < list.length && list[i]!.rating <= max; i++) out.push(list[i]!);
    return out;
  }
}

/** Window half-widths around the player's level: 75, widening by 75, up to 400. */
export const WINDOWS = [75, 150, 225, 300, 375, 400] as const;

/**
 * An unseen puzzle within 75 of `level`, widening the window by 75 up to 400; null if none is left.
 * Picks at random inside the first window that has one.
 */
export function pickNear(
  index: PuzzleIndex,
  theme: PuzzleTheme,
  level: number,
  seen: ReadonlySet<string>,
  random: () => number,
): LibraryPuzzle | null {
  for (const w of WINDOWS) {
    const open = index.range(theme, level - w, level + w).filter((p) => !seen.has(p.id));
    if (open.length > 0) return open[Math.floor(random() * open.length)]!;
  }
  return null;
}
