import type { Side } from '@rok/rules';
import type { BughouseLegal, DropRole, Pocket } from '@rok/shared';
import { type Premove, premoveAmong } from '@/boards/premove';
import type { PremoveDecision } from '@/stores/premoves';

const FILES = 'abcdefgh';

/**
 * Where each pocket piece could be premoved to: every square that's empty now (the opponent's move
 * may change that; it's checked when played), pawns never on the first or last row. Only pieces the
 * player holds; the others get no squares.
 */
export function dropPremoveSquares(fen: string, pocket: Pocket): Record<DropRole, string[]> {
  const empty: string[] = [];
  const rows = (fen.split(' ')[0] ?? '').split('/');
  rows.forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        for (let i = 0; i < Number(ch); i++) empty.push(`${FILES[file + i]}${8 - r}`);
        file += Number(ch);
      } else file += 1;
    }
  });
  const inner = empty.filter((sq) => sq[1] !== '1' && sq[1] !== '8');
  const squares = (role: DropRole) => (pocket[role] > 0 ? (role === 'p' ? inner : empty) : []);
  return { p: squares('p'), n: squares('n'), b: squares('b'), r: squares('r'), q: squares('q') };
}

/**
 * What to do with the next queued move or drop: wait while it isn't the player's turn on that board, play it once
 * the turn comes if the server lists it as legal, otherwise drop it.
 */
export function decideBughousePremove(turn: Side, myColor: Side, legal: BughouseLegal, premove: Premove): PremoveDecision<Premove> {
  if (turn !== myColor) return { kind: 'wait' };
  // Nothing to play yet: the partner may still send a piece.
  if (legal.moves.length === 0 && Object.values(legal.drops).every((s) => s.length === 0)) return { kind: 'wait' };
  const move = premove.drop ? (legal.drops[premove.drop].includes(premove.to) ? premove : null) : premoveAmong(legal.moves, premove);
  return move ? { kind: 'play', move } : { kind: 'drop' };
}
