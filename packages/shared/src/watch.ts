import { z } from 'zod';
import type { Color } from './games';
import type { FourArmy, FourPiece, FourStatus } from './modes/fourplayer';
import type { ClockView, ModeConfigs, ModeId, SessionResult, SessionSeatSummary, SessionStatus } from './sessions';

/** One side of a mini board: the seats playing it and the clock they share. */
export interface MiniSide {
  /** Seats playing this color here: one, or both partners in Hand and brain. */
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
  /** Someone playing it is in the room right now (a tournament's games can be played from elsewhere). */
  inRoom: boolean;
  createdAt: number;
  startedAt: number | null;
}

/** A live game as anyone watching the room may see it, small enough to send for every game at once. */
export type WatchGame = { [M in ModeId]: WatchGameBase & { mode: M; config: ModeConfigs[M] } }[ModeId];

/** Most boards one watch feed sends: about a screenful. */
export const WATCH_BOARDS_MAX = 24;

/** Which boards a watch feed sends: `ids` in that order, else the first `limit` games in Watch all order. */
export const watchBoardsInputSchema = z.object({
  ids: z.array(z.string().min(1).max(32)).max(WATCH_BOARDS_MAX).optional(),
  limit: z.number().int().min(1).max(WATCH_BOARDS_MAX).optional(),
  /** Only this tournament's games. */
  tournamentId: z.string().min(1).max(32).optional(),
});
export type WatchBoardsInput = z.infer<typeof watchBoardsInputSchema>;

/** Live games of a room (plus ones that just ended), as mini boards: what Watch all and the minis beside your game draw. */
export interface RoomBoards {
  roomId: string;
  /** The games asked for: by `ids`, else your games, then games with someone here, then the rest, oldest first. */
  games: WatchGame[];
  /** Every game in the feed, listed or not. */
  total: number;
}

/** One game in Watch all's list: enough to filter, search and page without its board. */
export interface WatchIndexEntry {
  id: string;
  mode: ModeId;
  status: SessionStatus;
  seats: SessionSeatSummary[];
  tournamentId: string | null;
  inRoom: boolean;
  createdAt: number;
}

/** Every game in the room's watch feed, without boards; sent when a game starts or ends. */
export interface WatchIndex {
  roomId: string;
  games: WatchIndexEntry[];
}
