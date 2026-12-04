import type { Color } from './games';
import type { FourArmy, FourPiece, FourStatus } from './modes/fourplayer';
import type { ClockView, ModeConfigs, ModeId, SessionResult, SessionSeatSummary, SessionStatus } from './sessions';

/** One side of a mini board: the seats playing it and the clock they share. */
export interface MiniSide {
  /** Seats playing this color here: one, both partners in Hand and brain, a whole team in Vote chess. */
  seats: string[];
  /** Key into the game's `clocks`; null when this side has no clock. */
  clock: string | null;
  /** Shown when no seat plays this side, e.g. "Computer". */
  label?: string;
}

/** One 8x8 board of a live game: just what a mini board draws. */
export interface MiniBoardState {
  /** FEN; only the piece placement is read. */
  fen: string;
  /** `from` is null for a Bughouse drop. */
  lastMove: { from: string | null; to: string } | null;
  /** Side to move; null once this board is over. */
  turn: Color | null;
  check: boolean;
  sides: Record<Color, MiniSide>;
}

/** 4 Player Chess, small: the pieces on the 14x14 board and who's still in. */
export interface MiniFourState {
  pieces: FourPiece[];
  /** Null once the game is over. */
  turn: FourArmy | null;
  lastMove: { from: string; to: string } | null;
  armies: Record<FourArmy, { status: FourStatus; points: number }>;
}

interface WatchGameBase {
  id: string;
  status: SessionStatus;
  seats: (SessionSeatSummary & { clock: string })[];
  /** Null for untimed games. */
  clocks: Record<string, ClockView> | null;
  /** Server time the clocks were sampled at. */
  serverNow: number;
  /** One per 8x8 board: one in most modes, two in Bughouse; empty in 4 Player Chess (see `four`). */
  boards: MiniBoardState[];
  four: MiniFourState | null;
  /** Set for a game that just ended; it stays listed for a little while. */
  result: SessionResult | null;
  tournamentId: string | null;
  createdAt: number;
  startedAt: number | null;
}

/** A live game as anyone watching the room may see it, small enough to send for every game at once. */
export type WatchGame = { [M in ModeId]: WatchGameBase & { mode: M; config: ModeConfigs[M] } }[ModeId];

/** Every live game in a room (plus ones that just ended): what Watch all and the minis beside your game draw. */
export interface RoomBoards {
  roomId: string;
  /** Oldest first. */
  games: WatchGame[];
}
