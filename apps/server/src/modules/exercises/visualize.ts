import type { VisualizeItem, VisualizeQuestion } from '@rok/shared';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

const NAMES: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const SIDE: Record<Color, string> = { w: 'White', b: 'Black' };

/** How the question names a piece so it is unambiguous: "light-squared bishop", "queen's knight", "e-pawn". */
function pieceName(chess: Chess, square: Square, origin: Square): string {
  const piece = chess.get(square);
  if (!piece) throw new Error(`No piece on ${square}`);
  const same = chess.findPiece(piece).length;
  const name = NAMES[piece.type];
  if (same === 1 && piece.type !== 'p') return name;
  if (piece.type === 'b') return `${chess.squareColor(square) === 'light' ? 'light' : 'dark'}-squared bishop`;
  if (piece.type === 'p') return `pawn that started on ${origin}`;
  if (piece.type === 'n' || piece.type === 'r') return `${'abcd'.includes(origin[0] as string) ? "queen's" : "king's"} ${name}`;
  return `${name} that started on ${origin}`;
}

/**
 * Plays `plies` half-moves of `moves` and asks two questions (screen 10): where the last piece moved by the
 * side that didn't move last now stands (tap a square), then which enemy piece attacks it (choose).
 * Returns null when the sequence is too short or the piece was captured.
 */
export function visualizeItem(id: string, moves: readonly string[], plies: number, random: () => number): VisualizeItem | null {
  if (moves.length < plies || plies < 2) return null;
  const chess = new Chess();
  // Where each piece started, keyed by its current square.
  const origin = new Map<string, Square>();
  for (const row of chess.board()) for (const p of row) if (p) origin.set(p.square, p.square);
  const lastMoved: Record<Color, Square | null> = { w: null, b: null };
  for (const san of moves.slice(0, plies)) {
    const move = chess.move(san);
    const from = origin.get(move.from) as Square;
    origin.delete(move.from);
    origin.set(move.to, from);
    if (move.isKingsideCastle() || move.isQueensideCastle()) {
      const rank = move.color === 'w' ? '1' : '8';
      const [rf, rt] = move.isKingsideCastle() ? ['h', 'f'] : ['a', 'd'];
      origin.delete(`${rf}${rank}`);
      origin.set(`${rt}${rank}`, `${rf}${rank}` as Square);
    }
    if (move.isEnPassant()) origin.delete(`${move.to[0]}${move.from[1]}`);
    lastMoved[move.color] = move.to;
  }
  const last = chess.history({ verbose: true }).at(-1);
  if (!last) return null;
  const asker: Color = last.color === 'w' ? 'b' : 'w';
  const square = lastMoved[asker];
  if (!square || chess.get(square)?.color !== asker) return null;
  const name = pieceName(chess, square, origin.get(square) ?? square);
  const enemy: Color = last.color;

  const describe = (sq: Square) => {
    const name = NAMES[chess.get(sq)?.type as PieceSymbol];
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} on ${sq}`;
  };
  const attackers = chess.attackers(square, enemy);
  const others = chess
    .board()
    .flat()
    .filter((p): p is NonNullable<typeof p> => !!p && p.color === enemy && p.type !== 'k' && !attackers.includes(p.square))
    // Nearby pieces make better distractors.
    .sort((a, b) => dist(a.square, square) - dist(b.square, square) || a.square.localeCompare(b.square));
  const pool = others.slice(0, 5);
  shuffle(pool, random);
  // Four options: the answer and distractors in random order, then "Nothing" (itself the answer when no piece attacks).
  const correct = attackers.length > 0 ? describe(attackers[Math.floor(random() * attackers.length)] as Square) : 'Nothing';
  const options = [
    ...(attackers.length > 0 ? [correct] : []),
    ...pool.slice(0, attackers.length > 0 ? 2 : 3).map((p) => describe(p.square)),
  ];
  shuffle(options, random);
  options.push('Nothing');

  const questions: [VisualizeQuestion, VisualizeQuestion] = [
    { kind: 'tap', text: `Where is ${SIDE[asker]}'s ${name}?`, answer: square },
    {
      kind: 'choose',
      text: `Which ${SIDE[enemy].toLowerCase()} piece attacks it?`,
      options: options.map((text) => ({ text, correct: text === correct })),
    },
  ];
  return { id, moves: moves.slice(0, plies), fen: chess.fen(), questions };
}

const dist = (a: string, b: string) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(Number(a[1]) - Number(b[1])));

function shuffle<T>(items: T[], random: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
}
