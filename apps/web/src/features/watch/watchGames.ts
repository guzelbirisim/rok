import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { Color, MiniBoardState, MiniSide, SessionResult, WatchGame } from '@rok/shared';

/** Name rows above and below a mini board, plus the gaps: what a cell needs besides the board itself. */
export const MINI_ROWS_PX = 40;
/** Smallest board worth drawing in the grid before it starts to scroll instead. */
export const MIN_GRID_BOARD = 84;
/** Smallest board in a rail beside a game. */
export const MIN_RAIL_BOARD = 72;

/**
 * Watch all order: your own games, then games with someone who's in the room with you, then the
 * rest (a tournament's absent players). Oldest first inside each group, so the newest come last.
 */
export function sortGames(games: readonly WatchGame[], meId: string, members: ReadonlySet<string>): WatchGame[] {
  const rank = (g: WatchGame) => {
    const users = g.seats.flatMap((s) => (s.user ? [s.user.id] : []));
    if (users.includes(meId)) return 0;
    return users.some((id) => members.has(id)) ? 1 : 2;
  };
  return games
    .map((g) => ({ g, r: rank(g) }))
    .sort((a, b) => a.r - b.r || a.g.createdAt - b.g.createdAt)
    .map(({ g }) => g);
}

/** Grid columns a game takes: Bughouse shows its two boards side by side. */
export const unitsOf = (game: WatchGame): number => (game.boards.length > 1 ? 2 : 1);

/**
 * Columns and board size that fit `units` cells into `width` x `height` with the biggest boards.
 * When even MIN_GRID_BOARD doesn't fit, the boards stay at that size and the grid scrolls.
 */
export function gridFit(units: number, width: number, height: number, gap: number): { cols: number; size: number } {
  if (units === 0 || width <= 0) return { cols: 1, size: 0 };
  let best = { cols: 1, size: 0 };
  for (let cols = 1; cols <= units; cols++) {
    const rows = Math.ceil(units / cols);
    const byWidth = (width - gap * (cols - 1)) / cols;
    const byHeight = (height - gap * (rows - 1)) / rows - MINI_ROWS_PX;
    const size = Math.floor(Math.min(byWidth, byHeight));
    if (size > best.size) best = { cols, size };
  }
  if (best.size >= MIN_GRID_BOARD) return best;
  const cols = Math.max(1, Math.min(units, Math.floor((width + gap) / (MIN_GRID_BOARD + gap))));
  return { cols, size: Math.floor(Math.min(MIN_GRID_BOARD * 1.4, (width - gap * (cols - 1)) / cols)) };
}

/**
 * How many minis a box beside a game shows, in how many columns, at what size. Shows as many games
 * as fit (up to `count`), bigger boards when that's a tie; zero when not even one fits.
 */
export function railFit(count: number, width: number, height: number, gap: number): { shown: number; cols: number; size: number } {
  let best = { shown: 0, cols: 1, size: 0 };
  if (count === 0 || width <= 0 || height <= 0) return best;
  for (let cols = 1; cols <= 3; cols++) {
    const size = Math.floor((width - gap * (cols - 1)) / cols);
    if (size < MIN_RAIL_BOARD) break;
    const rows = Math.floor((height + gap) / (size + MINI_ROWS_PX + gap));
    const shown = Math.min(count, rows * cols);
    if (shown > best.shown || (shown === best.shown && size > best.size)) best = { shown, cols, size };
  }
  return best;
}

/** Who plays a side: player names joined, the side's own label (the computer), or the seat's label. */
export function sideName(game: Pick<WatchGame, 'seats'>, side: MiniSide, meId: string): string {
  const names = side.seats.flatMap((id) => {
    const seat = game.seats.find((s) => s.id === id);
    if (!seat?.user) return [];
    return [seat.user.id === meId ? i18n._(msg`You`) : seat.user.name];
  });
  if (names.length > 0) return names.join(' + ');
  return side.label ?? game.seats.find((s) => s.id === side.seats[0])?.label ?? i18n._(msg`Open seat`);
}

/** Your color on that board when you play on it, so it's drawn from your side; White otherwise. */
export function bottomColor(game: Pick<WatchGame, 'seats'>, board: MiniBoardState, meId: string): Color {
  const mine = (side: MiniSide) => side.seats.some((id) => game.seats.find((s) => s.id === id)?.user?.id === meId);
  return mine(board.sides.black) && !mine(board.sides.white) ? 'black' : 'white';
}

/** True when it's your move on that board. */
export function yourTurnOn(game: Pick<WatchGame, 'seats' | 'status'>, board: MiniBoardState, meId: string): boolean {
  if (game.status !== 'active' || !board.turn) return false;
  return board.sides[board.turn].seats.some((id) => game.seats.find((s) => s.id === id)?.user?.id === meId);
}

/** Short result for the badge: "1-0" when the teams are the colors, otherwise "Draw" or "Over". */
export function resultBadge(result: SessionResult | null): string | null {
  if (!result || result.kind === 'aborted') return null;
  if (result.kind === 'draw') return '½-½';
  if (result.winners.length === 1 && result.winners[0] === 'white') return '1-0';
  if (result.winners.length === 1 && result.winners[0] === 'black') return '0-1';
  return i18n._(msg({ message: 'Over', context: 'game result' }));
}
