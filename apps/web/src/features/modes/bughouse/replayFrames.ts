import type { BughouseBoardId, BughouseReplay, BughouseSeat, Color, DropRole, Pocket } from '@rok/shared';

export interface ReplayBoard {
  fen: string;
  lastMove: { from: string; to: string } | null;
  pockets: Record<Color, Pocket>;
}

/** Both boards and all four clocks at one point of a stored Bughouse game. */
export interface BughouseFrame {
  boards: Record<BughouseBoardId, ReplayBoard>;
  /** Each seat's time left in ms at that moment. */
  clocks: Record<BughouseSeat, number>;
  /** The board the last move was on; null at the start. */
  moved: BughouseBoardId | null;
}

const ROLES: readonly DropRole[] = ['p', 'n', 'b', 'r', 'q'];
const SEATS: readonly BughouseSeat[] = ['a-white', 'a-black', 'b-white', 'b-black'];

/** `PNp` (white in capitals) as counts per side. */
export function parsePockets(text: string): Record<Color, Pocket> {
  const empty = (): Pocket => ({ p: 0, n: 0, b: 0, r: 0, q: 0 });
  const pockets = { white: empty(), black: empty() };
  for (const ch of text) {
    const role = ch.toLowerCase() as DropRole;
    if (!ROLES.includes(role)) continue;
    pockets[ch === role ? 'black' : 'white'][role] += 1;
  }
  return pockets;
}

const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/**
 * Every position of a stored game: `frames[0]` is the start, `frames[i + 1]` the moment after move `i`.
 * Clocks are rebuilt from the move times: on each board the side to move loses the time since that
 * board's last move, and gets the increment when it moves. (Time given away mid-game isn't stored.)
 */
export function bughouseFrames(replay: BughouseReplay): BughouseFrame[] {
  const tc = replay.start.timeControl;
  const start: ReplayBoard = { fen: replay.start.fen, lastMove: null, pockets: parsePockets('') };
  const boards: Record<BughouseBoardId, ReplayBoard> = { a: start, b: start };
  const remaining = Object.fromEntries(SEATS.map((s) => [s, tc.initialMs])) as Record<BughouseSeat, number>;
  const lastAt: Record<BughouseBoardId, number> = { a: 0, b: 0 };
  const clocksAt = (now: number): Record<BughouseSeat, number> => {
    const out = { ...remaining };
    for (const id of ['a', 'b'] as const) {
      const seat: BughouseSeat = `${id}-${turnOf(boards[id].fen)}`;
      out[seat] = Math.max(0, out[seat] - (now - lastAt[id]));
    }
    return out;
  };
  const frames: BughouseFrame[] = [{ boards: { ...boards }, clocks: { ...remaining }, moved: null }];
  for (const { move, at } of replay.moves) {
    const id = move.board;
    const mover: BughouseSeat = `${id}-${turnOf(boards[id].fen)}`;
    remaining[mover] = Math.max(0, remaining[mover] - (at - lastAt[id])) + tc.incrementMs;
    lastAt[id] = at;
    // Both `e2e4` and a drop's `N@f3` name the target in characters 3 and 4; a drop has no origin.
    const to = move.uci.slice(2, 4);
    const from = move.uci.includes('@') ? to : move.uci.slice(0, 2);
    boards[id] = { fen: move.fen, lastMove: { from, to }, pockets: parsePockets(move.pockets[id]) };
    const otherId: BughouseBoardId = id === 'a' ? 'b' : 'a';
    boards[otherId] = { ...boards[otherId], pockets: parsePockets(move.pockets[otherId]) };
    frames.push({ boards: { ...boards }, clocks: clocksAt(at), moved: id });
  }
  return frames;
}
