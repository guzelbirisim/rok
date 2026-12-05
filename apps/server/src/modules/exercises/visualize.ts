import type { I18n } from '@lingui/core';
import type { VisualizeItem, VisualizeQuestion } from '@rok/shared';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

/**
 * The first question, naming the piece so it is unambiguous: "light-squared bishop", "queen's knight",
 * "pawn that started on e2". One whole sentence per case and side, so translations can inflect the name.
 */
function whereIs(i18n: I18n, chess: Chess, square: Square, origin: Square): string {
  const piece = chess.get(square);
  if (!piece) throw new Error(`No piece on ${square}`);
  const white = piece.color === 'w';
  const unique = chess.findPiece(piece).length === 1;
  const queenside = 'abcd'.includes(origin[0] as string);
  const values = { square: origin };
  switch (piece.type) {
    case 'p':
      return white
        ? i18n._("Where is White's pawn that started on {square}?", values)
        : i18n._("Where is Black's pawn that started on {square}?", values);
    case 'b':
      if (unique) return white ? i18n._("Where is White's bishop?") : i18n._("Where is Black's bishop?");
      if (chess.squareColor(square) === 'light')
        return white ? i18n._("Where is White's light-squared bishop?") : i18n._("Where is Black's light-squared bishop?");
      return white ? i18n._("Where is White's dark-squared bishop?") : i18n._("Where is Black's dark-squared bishop?");
    case 'n':
      if (unique) return white ? i18n._("Where is White's knight?") : i18n._("Where is Black's knight?");
      if (queenside) return white ? i18n._("Where is White's queen's knight?") : i18n._("Where is Black's queen's knight?");
      return white ? i18n._("Where is White's king's knight?") : i18n._("Where is Black's king's knight?");
    case 'r':
      if (unique) return white ? i18n._("Where is White's rook?") : i18n._("Where is Black's rook?");
      if (queenside) return white ? i18n._("Where is White's queen's rook?") : i18n._("Where is Black's queen's rook?");
      return white ? i18n._("Where is White's king's rook?") : i18n._("Where is Black's king's rook?");
    case 'q':
      if (unique) return white ? i18n._("Where is White's queen?") : i18n._("Where is Black's queen?");
      return white
        ? i18n._("Where is White's queen that started on {square}?", values)
        : i18n._("Where is Black's queen that started on {square}?", values);
    case 'k':
      return white ? i18n._("Where is White's king?") : i18n._("Where is Black's king?");
  }
}

/** An answer option: "Knight on e5". */
function pieceOn(i18n: I18n, type: PieceSymbol, square: Square): string {
  switch (type) {
    case 'p':
      return i18n._('Pawn on {square}', { square });
    case 'n':
      return i18n._('Knight on {square}', { square });
    case 'b':
      return i18n._('Bishop on {square}', { square });
    case 'r':
      return i18n._('Rook on {square}', { square });
    case 'q':
      return i18n._('Queen on {square}', { square });
    case 'k':
      return i18n._('King on {square}', { square });
  }
}

/**
 * Plays `plies` half-moves of `moves` and asks two questions (screen 10): where the last piece moved by the
 * side that didn't move last now stands (tap a square), then which enemy piece attacks it (choose).
 * Returns null when the sequence is too short or the piece was captured.
 */
export function visualizeItem(id: string, moves: readonly string[], plies: number, random: () => number, i18n: I18n): VisualizeItem | null {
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
  const question = whereIs(i18n, chess, square, origin.get(square) ?? square);
  const enemy: Color = last.color;

  const describe = (sq: Square) => pieceOn(i18n, chess.get(sq)?.type ?? 'p', sq);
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
  const nothing = i18n._('Nothing');
  const correct = attackers.length > 0 ? describe(attackers[Math.floor(random() * attackers.length)] as Square) : nothing;
  const options = [
    ...(attackers.length > 0 ? [correct] : []),
    ...pool.slice(0, attackers.length > 0 ? 2 : 3).map((p) => describe(p.square)),
  ];
  shuffle(options, random);
  options.push(nothing);

  const questions: [VisualizeQuestion, VisualizeQuestion] = [
    { kind: 'tap', text: question, answer: square },
    {
      kind: 'choose',
      text: enemy === 'w' ? i18n._('Which white piece attacks it?') : i18n._('Which black piece attacks it?'),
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
