import { fourPlayer } from '@chessdc/rules';
import { FOUR_ARMIES, type FourArmy } from '@chessdc/shared';

/** Bright army colors, shared by pieces, corner badges and seat accents. */
export const ARMY_COLORS: Record<FourArmy, string> = {
  red: '#ff5a6e',
  blue: '#4c8dff',
  yellow: '#ffc72c',
  green: '#34c77b',
};
export const DEAD_COLOR = '#a3a3b5';

export const ARMY_LABELS: Record<FourArmy, string> = { red: 'Red', blue: 'Blue', yellow: 'Yellow', green: 'Green' };

export type Side = 'bottom' | 'left' | 'top' | 'right';
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/** Which army sits on each side when `bottom` is at the bottom; clockwise turn order runs bottom, left, top, right. */
export function sidesFor(bottom: FourArmy): Record<Side, FourArmy> {
  const at = (i: number) => FOUR_ARMIES[(FOUR_ARMIES.indexOf(bottom) + i) % 4]!;
  return { bottom: at(0), left: at(1), top: at(2), right: at(3) };
}

/** Each army's badge sits in the cut-away corner on its right hand, seen from the middle of the board. */
export const CORNER_OF_SIDE: Record<Side, Corner> = {
  bottom: 'bottom-right',
  left: 'bottom-left',
  top: 'top-left',
  right: 'top-right',
};

/** Grid cell (0-based, row 0 at the top) of a square name with `bottom` at the bottom, or null for a bad name. */
export function displayCell(square: string, bottom: FourArmy): { row: number; col: number } | null {
  const s = fourPlayer.parseSquare(square);
  if (s === null) return null;
  let x = fourPlayer.fileOf(s);
  let y = fourPlayer.rankOf(s);
  // Each step turns the board a quarter counterclockwise, bringing the next army round to the bottom.
  for (let i = 0; i < FOUR_ARMIES.indexOf(bottom); i++) [x, y] = [13 - y, x];
  return { row: 13 - y, col: x };
}

/** Every playable square name. */
export const SQUARE_NAMES: readonly string[] = fourPlayer.SQUARES.map(fourPlayer.squareName);

/** Light or dark, checkered like a normal board (d1 light, like h1 on 8x8 from White's side). */
export function isDark(square: string): boolean {
  const s = fourPlayer.parseSquare(square) ?? 0;
  return (fourPlayer.fileOf(s) + fourPlayer.rankOf(s)) % 2 === 0;
}

/** Splits "e10e11q" into its parts. */
export function parseUci(uci: string): { from: string; to: string; promotion: string | null } | null {
  const m = /^([a-n](?:1[0-4]|[1-9]))([a-n](?:1[0-4]|[1-9]))([qrbn])?$/.exec(uci);
  return m ? { from: m[1]!, to: m[2]!, promotion: m[3] ?? null } : null;
}
