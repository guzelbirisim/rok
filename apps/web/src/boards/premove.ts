import type { MoveInput, Side } from '@chessdc/rules';
import { Chess, type Square } from 'chess.js';

/** A move queued while it's the opponent's turn. */
export interface Premove {
  from: string;
  to: string;
  /** Pawns reaching the last row; defaults to a queen when played. */
  promotion?: string;
}

export interface PremoveTarget {
  from: string;
  to: string;
}

const FILES = 'abcdefgh';

function squareAt(file: number, rank: number): string | null {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? `${FILES[file]}${rank + 1}` : null;
}

const KNIGHT_JUMPS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;
const ROOK_LINES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const BISHOP_LINES = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/**
 * Where each of `side`'s pieces could be premoved, lichess-style: by how the piece moves, ignoring
 * whose turn it is and whatever stands in the way (the opponent's next move may clear the path, take
 * the piece on the target square, or recapture). The real legality check happens when it's played.
 */
export function premoveTargets(fen: string, side: Side): PremoveTarget[] {
  const chess = new Chess(fen);
  const color = side === 'white' ? 'w' : 'b';
  const castling = fen.split(' ')[2] ?? '-';
  const targets: PremoveTarget[] = [];

  chess.board().forEach((row, r) => {
    row.forEach((piece, f) => {
      if (!piece || piece.color !== color) return;
      const rank = 7 - r;
      const from = squareAt(f, rank)!;
      const add = (file: number, rnk: number) => {
        const to = squareAt(file, rnk);
        if (to) targets.push({ from, to });
      };
      const slide = (lines: readonly (readonly [number, number])[]) => {
        for (const [df, dr] of lines) for (let i = 1; i < 8; i++) add(f + df * i, rank + dr * i);
      };
      switch (piece.type) {
        case 'p': {
          const dir = color === 'w' ? 1 : -1;
          add(f, rank + dir);
          if (rank === (color === 'w' ? 1 : 6)) add(f, rank + 2 * dir);
          add(f - 1, rank + dir);
          add(f + 1, rank + dir);
          break;
        }
        case 'n':
          for (const [df, dr] of KNIGHT_JUMPS) add(f + df, rank + dr);
          break;
        case 'b':
          slide(BISHOP_LINES);
          break;
        case 'r':
          slide(ROOK_LINES);
          break;
        case 'q':
          slide([...ROOK_LINES, ...BISHOP_LINES]);
          break;
        case 'k': {
          for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) if (df || dr) add(f + df, rank + dr);
          // Castling while the rights are still there; whether it's legal then is checked when played.
          const home = color === 'w' ? 'e1' : 'e8';
          if (from === home) {
            if (castling.includes(color === 'w' ? 'K' : 'k')) add(6, rank);
            if (castling.includes(color === 'w' ? 'Q' : 'q')) add(2, rank);
          }
          break;
        }
      }
    });
  });
  return targets;
}

export type PremoveDecision = { kind: 'wait' } | { kind: 'play'; move: MoveInput } | { kind: 'drop' };

/**
 * What to do with a queued premove in `fen`: keep waiting while it's still the opponent's turn,
 * play it once it's `side`'s turn and the move is legal, or drop it when it no longer is.
 */
export function decidePremove(fen: string, side: Side, premove: Premove): PremoveDecision {
  const chess = new Chess(fen);
  if (chess.turn() !== (side === 'white' ? 'w' : 'b')) return { kind: 'wait' };
  const legal = chess.moves({ square: premove.from as Square, verbose: true }).filter((m) => m.to === premove.to);
  const first = legal[0];
  if (!first) return { kind: 'drop' };
  if (!first.isPromotion()) return { kind: 'play', move: { from: premove.from, to: premove.to } };
  const promotion = premove.promotion ?? 'q';
  return legal.some((m) => m.promotion === promotion)
    ? { kind: 'play', move: { from: premove.from, to: premove.to, promotion } }
    : { kind: 'drop' };
}
