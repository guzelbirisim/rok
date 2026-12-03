import { z } from 'zod';
import type { Color } from '../games';
import { DEFAULT_BUGHOUSE_TIME_CONTROL } from './bughouseDefaults';

export { DEFAULT_BUGHOUSE_TIME_CONTROL } from './bughouseDefaults';

/**
 * Bughouse: two boards, two teams of two. Board A white and board B black are team 1; board A
 * black and board B white are team 2. Captures go to the partner's pocket.
 */
export const BUGHOUSE_BOARDS = ['a', 'b'] as const;
export type BughouseBoardId = (typeof BUGHOUSE_BOARDS)[number];

export const BUGHOUSE_TEAMS = ['team1', 'team2'] as const;
export type BughouseTeam = (typeof BUGHOUSE_TEAMS)[number];

export const BUGHOUSE_SEATS = ['a-white', 'a-black', 'b-white', 'b-black'] as const;
export type BughouseSeat = (typeof BUGHOUSE_SEATS)[number];

/** Pieces a pocket can hold, by their lowercase letter. Kings never leave the board. */
export const DROP_ROLES = ['p', 'n', 'b', 'r', 'q'] as const;
export type DropRole = (typeof DROP_ROLES)[number];

export type Pocket = Record<DropRole, number>;

export const bughouseConfigSchema = z.object({
  timeControl: z
    .object({
      initialMs: z
        .number()
        .int()
        .min(30_000)
        .max(60 * 60_000),
      incrementMs: z.number().int().min(0).max(30_000),
    })
    .default(DEFAULT_BUGHOUSE_TIME_CONTROL),
});
export type BughouseConfig = z.infer<typeof bughouseConfigSchema>;

/** Quick-chat chips a player can send to their partner. */
export const BUGHOUSE_HINTS = ['need-p', 'need-n', 'need-b', 'need-r', 'need-q', 'wait', 'hurry', 'thanks'] as const;
export type BughouseHint = (typeof BUGHOUSE_HINTS)[number];

export const bughouseCommandSchema = z.discriminatedUnion('type', [
  /**
   * `move` is UCI (`e2e4`, `e7e8q`) or a drop (`N@f3`, `P@e4`). `ply` is the number of moves played
   * on that board when the move was made; a stale ply is rejected.
   */
  z.object({
    type: z.literal('move'),
    board: z.enum(BUGHOUSE_BOARDS),
    move: z.string().regex(/^(?:[a-h][1-8][a-h][1-8][qrbn]?|[PNBRQ]@[a-h][1-8])$/),
    ply: z.number().int().min(0),
  }),
  /** Resigns for the whole team. */
  z.object({ type: z.literal('resign') }),
  z.object({ type: z.literal('hint'), hint: z.enum(BUGHOUSE_HINTS) }),
]);
export type BughouseCommand = z.infer<typeof bughouseCommandSchema>;

export interface BughouseMove {
  /** UCI or drop notation, e.g. `e2e4` or `N@f3`. */
  uci: string;
  san: string;
}

export interface BughouseBoardView {
  id: BughouseBoardId;
  /** Plain FEN of the pieces on the board (no pockets), for the board renderer. */
  fen: string;
  turn: Color;
  /** Moves played on this board; send its length as `ply`. */
  moves: BughouseMove[];
  /** `from` is null for a drop. */
  lastMove: { from: string | null; to: string } | null;
  check: boolean;
  /** The side to move can't move right now and has to wait for a piece to drop. */
  waiting: boolean;
  /** Squares holding promoted pieces; they go back to the pocket as pawns when captured. */
  promoted: string[];
  pockets: Record<Color, Pocket>;
  seats: Record<Color, BughouseSeat>;
}

export interface BughouseHintView {
  /** Counts up per game; identifies a hint across snapshots. */
  id: number;
  seat: BughouseSeat;
  hint: BughouseHint;
  at: number;
}

export interface BughouseView {
  boards: Record<BughouseBoardId, BughouseBoardView>;
  /** The viewer's seat; null for spectators. */
  you: { seat: BughouseSeat; board: BughouseBoardId; color: Color; team: BughouseTeam } | null;
  /** UCI moves the viewer may play now; empty unless it's their turn. */
  legalMoves: string[];
  /** Squares each pocket piece may be dropped on now; empty unless it's their turn. */
  legalDrops: Record<DropRole, string[]>;
  /** Recent quick-chat from the viewer's team, newest last. Spectators see none. */
  hints: BughouseHintView[];
  /** `winner` null: a draw (both teams' clocks ran out at once) or, with reason 'aborted', no game. */
  outcome: { winner: BughouseTeam | null; board: BughouseBoardId | null; reason: BughouseTermination } | null;
}

export type BughouseTermination = 'checkmate' | 'resign' | 'timeout' | 'abandoned' | 'aborted';

declare module '../sessions' {
  interface ModeConfigs {
    bughouse: BughouseConfig;
  }
  interface ModeCommands {
    bughouse: BughouseCommand;
  }
  interface ModeViews {
    bughouse: BughouseView;
  }
}
