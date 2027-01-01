import type { MoveInput, Side } from '@rok/rules';
import type { DropRole } from '@rok/shared';
import { Chess, type Square } from 'chess.js';
import type { PremoveDecision } from '@/stores/premoves';

/** A move queued while it's the opponent's turn. */
export interface Premove {
  from: string;
  to: string;
  /** Pawns reaching the last row; defaults to a queen when played. */
  promotion?: string;
  /** Bughouse: this pocket piece dropped on `to` (and `from` is the same square). */
  drop?: DropRole;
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

/** Plies played up to `fen`, counted from move 1. */
export function plyOf(fen: string): number {
  const [, turn, , , , move] = fen.split(' ');
  return (Number(move) || 1) * 2 + (turn === 'b' ? 1 : 0);
}

/**
 * The position as if `side`'s queued premoves had all been played, for showing them on the board and picking the
 * next one. Pawns become queens and castling brings the rook along. One whose piece is gone is skipped.
 */
export function premovedFen(fen: string, side: Side, queue: readonly Premove[]): string {
  if (queue.length === 0) return fen;
  const color = side === 'white' ? 'w' : 'b';
  // Without validation: a premove can land on a king that will have moved by then.
  const chess = new Chess(fen, { skipValidation: true });
  for (const { from, to, promotion, drop } of queue) {
    if (drop) {
      chess.put({ type: drop, color }, to as Square);
      continue;
    }
    const piece = chess.get(from as Square);
    if (piece?.color !== color) continue;
    chess.remove(from as Square);
    const promotes = piece.type === 'p' && (to[1] === '1' || to[1] === '8');
    chess.put({ type: promotes ? ((promotion ?? 'q') as 'q') : piece.type, color }, to as Square);
    if (piece.type === 'k' && from[0] === 'e' && (to[0] === 'g' || to[0] === 'c')) {
      const rank = from[1];
      const rook = chess.remove(`${to[0] === 'g' ? 'h' : 'a'}${rank}` as Square);
      if (rook) chess.put(rook, `${to[0] === 'g' ? 'f' : 'd'}${rank}` as Square);
    }
  }
  return chess.fen();
}

/**
 * Where each of `side`'s pieces could be premoved: by how the piece moves, ignoring
 * whose turn it is and whatever stands in the way (the opponent's next move may clear the path, take
 * the piece on the target square, or recapture). The real legality check happens when it's played.
 */
export function premoveTargets(fen: string, side: Side): PremoveTarget[] {
  const chess = new Chess(fen, { skipValidation: true });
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

/** The move `premove` is among the server's `legalMoves` (UCI), or null when it isn't one. A promotion defaults to a queen. */
export function premoveAmong(legalMoves: readonly string[], { from, to, promotion = 'q' }: Premove): MoveInput | null {
  if (legalMoves.includes(`${from}${to}`)) return { from, to };
  return legalMoves.includes(`${from}${to}${promotion}`) ? { from, to, promotion } : null;
}

/**
 * What to do with a queued premove in `fen`: keep waiting while it's still the opponent's turn,
 * play it once it's `side`'s turn and the move is legal, or drop it when it no longer is.
 */
export function decidePremove(fen: string, side: Side, premove: Premove): PremoveDecision<MoveInput> {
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
