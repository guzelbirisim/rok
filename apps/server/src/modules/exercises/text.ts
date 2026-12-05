import type { I18n } from '@lingui/core';
import type { CountingItem, Sq, ThreatItem, ThreatOption } from '@rok/shared';
import { Chess, type PieceSymbol, type Square } from 'chess.js';

// The generated Count the captures and What do they want? sets store facts only (see
// scripts/learn/build-exercises.ts); the words around them are written here, in the player's language.

/** A counting exercise as stored: the answer's facts, without the words. */
export interface CountingSource extends Omit<CountingItem, 'options' | 'explain'> {
  /** What the capture does once every trade on the square is done, or `pinned` when a defender can't take back. */
  verdict: 'wins' | 'even' | 'loses' | 'pinned';
  /** The pinned defender's square (verdict `pinned`), else null. */
  pinned: Sq | null;
}

/** A threats exercise as stored; captions and explanations are written from the moves. */
export interface ThreatSource extends Omit<ThreatItem, 'options'> {
  /** `mate`: the threat leads to mate (else it wins material); always false for a distractor. */
  options: { san: string; uci: string; threat: boolean; mate: boolean }[];
}

/** "knight", as a word inside a sentence. */
export function pieceName(i18n: I18n, type: PieceSymbol): string {
  switch (type) {
    case 'p':
      return i18n._('pawn');
    case 'n':
      return i18n._('knight');
    case 'b':
      return i18n._('bishop');
    case 'r':
      return i18n._('rook');
    case 'q':
      return i18n._('queen');
    case 'k':
      return i18n._('king');
  }
}

/** "a knight", "two knights", "the queen". */
function pieceCount(i18n: I18n, type: PieceSymbol, count: number): string {
  switch (type) {
    case 'p':
      return i18n._('{count, plural, one {a pawn} =2 {two pawns} =3 {three pawns} =4 {four pawns} =5 {five pawns} other {# pawns}}', {
        count,
      });
    case 'n':
      return i18n._('{count, plural, one {a knight} =2 {two knights} =3 {three knights} other {# knights}}', { count });
    case 'b':
      return i18n._('{count, plural, one {a bishop} =2 {two bishops} =3 {three bishops} other {# bishops}}', { count });
    case 'r':
      return i18n._('{count, plural, one {a rook} =2 {two rooks} =3 {three rooks} other {# rooks}}', { count });
    case 'q':
      return i18n._('{count, plural, one {the queen} =2 {two queens} =3 {three queens} other {# queens}}', { count });
    case 'k':
      return i18n._('the king');
  }
}

/** "a bishop, a knight and the queen": the pieces on `squares`, grouped by kind in order of appearance. */
function pieceList(i18n: I18n, board: Chess, squares: readonly Sq[]): string {
  const counts = new Map<PieceSymbol, number>();
  for (const sq of squares) {
    const type = board.get(sq as Square)?.type ?? 'p';
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  const parts = [...counts].map(([type, n]) => pieceCount(i18n, type, n));
  const last = parts.pop() ?? '';
  return parts.length === 0 ? last : i18n._('{items} and {last}', { items: parts.join(', '), last });
}

function winsThe(i18n: I18n, type: PieceSymbol): string {
  switch (type) {
    case 'p':
      return i18n._('Yes, wins the pawn');
    case 'n':
      return i18n._('Yes, wins the knight');
    case 'b':
      return i18n._('Yes, wins the bishop');
    case 'r':
      return i18n._('Yes, wins the rook');
    case 'q':
    case 'k':
      return i18n._('Yes, wins the queen');
  }
}

function losesThe(i18n: I18n, type: PieceSymbol): string {
  switch (type) {
    case 'p':
      return i18n._('No, loses the pawn');
    case 'n':
      return i18n._('No, loses the knight');
    case 'b':
      return i18n._('No, loses the bishop');
    case 'r':
      return i18n._('No, loses the rook');
    case 'q':
      return i18n._('No, loses the queen');
    case 'k':
      return i18n._('No, loses the king');
  }
}

/** A counting exercise with its answers and explanation in the player's language. */
export function countingItem(source: CountingSource, i18n: I18n): CountingItem {
  const { verdict, pinned, ...item } = source;
  const board = new Chess(item.fen);
  const square = item.uci.slice(2, 4);
  const mover = board.get(item.uci.slice(0, 2) as Square);
  const victim = board.get(square as Square)?.type ?? 'p';
  const moverType = mover?.type ?? 'p';
  const white = mover?.color !== 'b';
  const values = {
    attackers: item.attackers.length,
    square,
    attackerList: pieceList(i18n, board, item.attackers),
    defenders: item.defenders.length,
    defenderList: pieceList(i18n, board, item.defenders),
  };
  const counts = white
    ? i18n._(
        'White has {attackers} attackers on {square} ({attackerList}). Black has {defenders, plural, one {# defender} other {# defenders}} ({defenderList}).',
        values,
      )
    : i18n._(
        'Black has {attackers} attackers on {square} ({attackerList}). White has {defenders, plural, one {# defender} other {# defenders}} ({defenderList}).',
        values,
      );
  const san = item.san;
  let why: string;
  if (verdict === 'pinned') {
    const piece = pieceName(i18n, board.get(pinned as Square)?.type ?? 'p');
    const pin = i18n._("Counting alone is wrong here: the {piece} on {square} is pinned to its king, so it can't take back.", {
      piece,
      square: pinned,
    });
    why = `${pin} ${item.safe ? i18n._('{san} is safe.', { san }) : i18n._('{san} still loses material.', { san })}`;
  } else if (verdict === 'wins')
    why = white
      ? i18n._('So {san} wins material: when the trades on {square} are done, White is ahead.', { san, square })
      : i18n._('So {san} wins material: when the trades on {square} are done, Black is ahead.', { san, square });
  else if (verdict === 'even') why = i18n._('So {san} is an even trade: both sides give up the same.', { san });
  else {
    const piece = pieceName(i18n, moverType);
    why = white
      ? i18n._('So {san} loses material: the {piece} is worth more than what White gets back.', { san, piece })
      : i18n._('So {san} loses material: the {piece} is worth more than what Black gets back.', { san, piece });
  }
  const yes = item.safe && verdict === 'even' ? i18n._("Yes, it's an even trade") : winsThe(i18n, victim);
  return {
    ...item,
    options: [
      { text: yes, correct: item.safe },
      { text: losesThe(i18n, moverType), correct: !item.safe },
    ],
    explain: `${counts} ${why}`,
  };
}

/** "Qxb7, taking the pawn and check", from the move itself. */
function caption(i18n: I18n, san: string, captured: PieceSymbol | null): string {
  if (san.endsWith('#')) return i18n._('{san}, mate', { san });
  const check = san.endsWith('+');
  switch (captured) {
    case null:
      return check ? i18n._('{san}, check', { san }) : san;
    case 'p':
      return check ? i18n._('{san}, taking the pawn and check', { san }) : i18n._('{san}, taking the pawn', { san });
    case 'n':
      return check ? i18n._('{san}, taking the knight and check', { san }) : i18n._('{san}, taking the knight', { san });
    case 'b':
      return check ? i18n._('{san}, taking the bishop and check', { san }) : i18n._('{san}, taking the bishop', { san });
    case 'r':
      return check ? i18n._('{san}, taking the rook and check', { san }) : i18n._('{san}, taking the rook', { san });
    case 'q':
    case 'k':
      return check ? i18n._('{san}, taking the queen and check', { san }) : i18n._('{san}, taking the queen', { san });
  }
}

/** A threats exercise with captions and explanations in the player's language. */
export function threatItem(source: ThreatSource, i18n: I18n): ThreatItem {
  const board = new Chess(source.fen);
  // The threats are the opponent's moves: the player is to move in `fen`.
  const opponentWhite = board.turn() === 'b';
  const options = source.options.map(({ san, uci, threat, mate }): ThreatOption => {
    const captured = san.includes('x') ? (board.get(uci.slice(2, 4) as Square)?.type ?? 'p') : null;
    const why = threat
      ? mate
        ? i18n._('{san} leads to mate if you ignore it.', { san })
        : i18n._('{san} wins material next move if you ignore it.', { san })
      : opponentWhite
        ? i18n._("{san} is a fine idea for White, but it isn't a threat yet: nothing gets won next move.", { san })
        : i18n._("{san} is a fine idea for Black, but it isn't a threat yet: nothing gets won next move.", { san });
    return { san, uci, caption: caption(i18n, san, captured), threat, why };
  });
  return { ...source, options };
}
