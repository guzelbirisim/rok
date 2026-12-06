import type { I18n } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import type { Color } from '@rok/shared';
import { joinList } from './quest';

type Letter = 'q' | 'r' | 'b' | 'n' | 'p';

const PIECES: readonly { letter: Letter; value: number }[] = [
  { letter: 'q', value: 9 },
  { letter: 'r', value: 5 },
  { letter: 'b', value: 3 },
  { letter: 'n', value: 3 },
  { letter: 'p', value: 1 },
];

/** Per piece type: how many more `color` has than the opponent. */
function pieceSurplus(fen: string, color: Color): Map<Letter, number> {
  const surplus = new Map<Letter, number>(PIECES.map((p) => [p.letter, 0]));
  for (const ch of fen.split(' ')[0] ?? '') {
    const letter = ch.toLowerCase() as Letter;
    const count = surplus.get(letter);
    if (count === undefined) continue;
    const mine = (ch === letter) === (color === 'black');
    surplus.set(letter, count + (mine ? 1 : -1));
  }
  return surplus;
}

function pieceCount(i18n: I18n, letter: Letter, n: number): string {
  switch (letter) {
    case 'q':
      return i18n._(msg`${plural(n, { one: 'a queen', other: '# queens' })}`);
    case 'r':
      return i18n._(msg`${plural(n, { one: 'a rook', other: '# rooks' })}`);
    case 'b':
      return i18n._(msg`${plural(n, { one: 'a bishop', other: '# bishops' })}`);
    case 'n':
      return i18n._(msg`${plural(n, { one: 'a knight', other: '# knights' })}`);
    case 'p':
      return i18n._(msg`${plural(n, { one: 'a pawn', other: '# pawns' })}`);
  }
}

/** "a rook", "a knight and 2 pawns"; null when it would take more than two piece types. */
function describe(i18n: I18n, surplus: Map<Letter, number>, sign: 1 | -1): string | null {
  const kinds = PIECES.filter((p) => sign * surplus.get(p.letter)! > 0);
  if (kinds.length > 2) return null;
  const names = kinds.map((p) => pieceCount(i18n, p.letter, sign * surplus.get(p.letter)!));
  return joinList(i18n, names);
}

/** "Up a rook", "Up a knight and 2 pawns", "Up a rook for a pawn", or "Up 7 points" when it gets complicated. */
export function materialEdgeText(i18n: I18n, fen: string, color: Color): string {
  const surplus = pieceSurplus(fen, color);
  const points = PIECES.reduce((sum, p) => sum + p.value * surplus.get(p.letter)!, 0);
  if (points === 0) return i18n._(msg`Even material`);
  if (points < 0) return i18n._(msg`${plural(-points, { one: 'Down # point', other: 'Down # points' })}`);
  const extra = describe(i18n, surplus, 1);
  const missing = describe(i18n, surplus, -1);
  if (extra === null || missing === null) return i18n._(msg`${plural(points, { one: 'Up # point', other: 'Up # points' })}`);
  const text = missing ? i18n._(msg`Up ${extra} for ${missing}`) : i18n._(msg`Up ${extra}`);
  // Some languages put the piece list first ("bir kale önde" in Turkish), and the text starts a sentence.
  return text.charAt(0).toLocaleUpperCase(i18n.locale) + text.slice(1);
}
