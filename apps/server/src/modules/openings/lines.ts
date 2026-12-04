import fs from 'node:fs';
import { START_FEN, uciToMove } from '@rok/rules';
import { Chess } from 'chess.js';
import { z } from 'zod';

/**
 * The named opening lines (lichess-org/chess-openings, CC0) as built by scripts/learn/build-openings.ts,
 * and the "Popular here" sample. Both load lazily on first use.
 */
export const LINES_FILE = new URL('./content/data/lines.json', import.meta.url);
export const POPULAR_FILE = new URL('./content/data/courses.json', import.meta.url);

/** FEN without the move counters; the key the web's opening names use too (lib/openings). */
export const epdOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
export const fenOf = (epd: string) => `${epd} 0 1`;

export const linesFileSchema = z.object({
  source: z.string(),
  license: z.string(),
  /** [eco, name, UCI moves separated by spaces, EPD of the final position]. The EPD saves replaying 3,800 lines on load. */
  lines: z.array(z.tuple([z.string(), z.string(), z.string(), z.string()])),
});
export type LinesFile = z.infer<typeof linesFileSchema>;

export const popularFileSchema = z.object({
  source: z.string(),
  license: z.string(),
  games: z.number().int(),
  minRating: z.number().int(),
  /** Course position (EPD) to sampled games through it and the moves chosen there, most played first. */
  positions: z.record(z.string(), z.object({ n: z.number().int(), moves: z.array(z.tuple([z.string(), z.number().int()])) })),
});
export type PopularFile = z.infer<typeof popularFileSchema>;

export interface NamedLine {
  eco: string;
  name: string;
  /** UCI moves separated by spaces. */
  moves: string;
  /** Final position. */
  epd: string;
}

/**
 * Opening names by position (so transpositions are named), and "book": every move sequence that starts a
 * named line, as UCI joined by spaces.
 */
export class OpeningBook {
  private readonly names = new Map<string, { eco: string; name: string }>();
  private readonly prefixes = new Set<string>();

  constructor(lines: readonly NamedLine[]) {
    for (const line of lines) {
      // Some lines transpose into an earlier one; the first in file order keeps the name (as on the web).
      if (!this.names.has(line.epd)) this.names.set(line.epd, { eco: line.eco, name: line.name });
      let at = line.moves.indexOf(' ');
      while (at > 0) {
        this.prefixes.add(line.moves.slice(0, at));
        at = line.moves.indexOf(' ', at + 1);
      }
      this.prefixes.add(line.moves);
    }
  }

  name(epd: string): { eco: string; name: string } | null {
    return this.names.get(epd) ?? null;
  }

  /** Whether these moves from the start follow a named line. */
  inBook(moves: readonly string[]): boolean {
    return moves.length === 0 || this.prefixes.has(moves.join(' '));
  }

  /** The deepest named position among `epds` (positions of one game, in order). */
  deepest(epds: readonly string[]): { eco: string; name: string; ply: number } | null {
    for (let ply = epds.length - 1; ply >= 0; ply--) {
      const hit = this.names.get(epds[ply] as string);
      if (hit) return { ...hit, ply };
    }
    return null;
  }
}

let book: OpeningBook | null = null;
let popular: PopularFile | null = null;

export function loadBook(file: URL = LINES_FILE): OpeningBook {
  book ??= new OpeningBook(
    linesFileSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8'))).lines.map(([eco, name, moves, epd]) => ({ eco, name, moves, epd })),
  );
  return book;
}

export function loadPopular(file: URL = POPULAR_FILE): PopularFile {
  popular ??= popularFileSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
  return popular;
}

export interface Positions {
  epds: string[];
  fens: string[];
  sans: string[];
}

/** The positions of a game from the start: epds[0] is the start, epds[i] after i half-moves. Stops at an illegal move. */
export function positionsOf(moves: readonly string[], maxPlies = moves.length): Positions {
  const chess = new Chess(START_FEN);
  const fens = [chess.fen()];
  const sans: string[] = [];
  for (const uci of moves.slice(0, maxPlies)) {
    try {
      sans.push(chess.move(uciToMove(uci)).san);
    } catch {
      break;
    }
    fens.push(chess.fen());
  }
  return { epds: fens.map(epdOf), fens, sans };
}

/** SAN of one UCI move in a position; the UCI itself if the move is illegal there. */
export function sanOf(fen: string, uci: string): string {
  try {
    return new Chess(fen).move(uciToMove(uci)).san;
  } catch {
    return uci;
  }
}

export interface OpeningRow {
  eco: string;
  name: string;
  pgn: string;
}

/** One of lichess-org/chess-openings' `a.tsv` to `e.tsv`: a header row, then eco, name and pgn columns by name. */
export function parseOpeningsTsv(text: string): OpeningRow[] {
  const rows = text.replace(/\r/g, '').trim().split('\n');
  const header = rows.shift()?.split('\t') ?? [];
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`The opening list has no "${name}" column`);
    return i;
  };
  const [eco, name, pgn] = [col('eco'), col('name'), col('pgn')];
  return rows.map((row) => {
    const cells = row.split('\t');
    return { eco: cells[eco] ?? '', name: cells[name] ?? '', pgn: cells[pgn] ?? '' };
  });
}
