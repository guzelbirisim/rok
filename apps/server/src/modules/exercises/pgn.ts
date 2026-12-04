import { Chess } from 'chess.js';

export interface ParsedGame {
  headers: Record<string, string>;
  /** SAN moves from the starting position. */
  moves: string[];
  /** Comments after a move, by ply index. */
  notes: Record<number, string>;
}

/** Splits a multi-game PGN file into one string per game. */
export function splitPgn(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n(?=\[Event )/)
    .map((g) => g.trim())
    .filter(Boolean);
}

/** Parses one game with chess.js (throws on an illegal move) and maps each comment to the ply it follows. */
export function parseGame(pgn: string): ParsedGame {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const moves = chess.history();
  const plyByFen = new Map<string, number>();
  const replay = new Chess();
  moves.forEach((san, ply) => {
    replay.move(san);
    plyByFen.set(replay.fen(), ply);
  });
  const notes: Record<number, string> = {};
  for (const { fen, comment } of chess.getComments()) {
    const ply = plyByFen.get(fen);
    if (ply !== undefined && comment) notes[ply] = comment.trim();
  }
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(chess.getHeaders())) if (v) headers[k] = v;
  return { headers, moves, notes };
}
