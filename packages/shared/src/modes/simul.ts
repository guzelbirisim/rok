import { z } from 'zod';
import type { Color, GameResult, Termination } from '../games';
import { type StandardMove, standardConfigSchema } from './standard';

/** Most friends one host can play at once. */
export const SIMUL_MAX_BOARDS = 6;
/** Fewest friends a simul starts with. */
export const SIMUL_MIN_BOARDS = 2;

/** The host's seat. Friends sit at board seats `b1`..`b6`. */
export const SIMUL_HOST_SEAT = 'host';
export const SIMUL_BOARD_SEATS = Array.from({ length: SIMUL_MAX_BOARDS }, (_, i) => `b${i + 1}`);

/** Every friend is on one team against the host, so the session's result is the total score. */
export const SIMUL_HOST_TEAM = 'host';
export const SIMUL_FRIENDS_TEAM = 'friends';

/** The host gets this many times the base time on each board's clock. */
export const SIMUL_HOST_TIME_FACTOR = 2;

/** One host against 2 to 6 friends, a standard board per friend. */
export const simulConfigSchema = z.object({
  /** Base time per board; the host's clock on each board starts with twice this. Null for no clock. */
  timeControl: standardConfigSchema.shape.timeControl,
  /** 'white': the host is White everywhere. 'alternate': White on boards 1, 3, 5 and Black on 2, 4, 6. */
  colors: z.enum(['white', 'alternate']),
});
export type SimulConfig = z.infer<typeof simulConfigSchema>;

const boardSeat = z.string().regex(/^b[1-6]$/);

/** Every command names its board (a friend's seat id). Friends can only act on their own board. */
export const simulCommandSchema = z.discriminatedUnion('type', [
  /** `ply` is the number of moves played on that board when the move was made; a stale ply is rejected. */
  z.object({
    type: z.literal('move'),
    board: boardSeat,
    uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/),
    ply: z.number().int().min(0),
  }),
  z.object({ type: z.literal('resign'), board: boardSeat }),
  /** Ends that board without a result; only before both sides have moved there. */
  z.object({ type: z.literal('abort'), board: boardSeat }),
  z.object({
    type: z.literal('draw'),
    board: boardSeat,
    action: z.enum(['offer', 'accept', 'decline']),
    offerId: z.number().int().min(1).optional(),
  }),
]);
export type SimulCommand = z.infer<typeof simulCommandSchema>;

export interface SimulBoardView {
  /** The friend's seat id, which also names the board in commands. */
  seat: string;
  /** 1-based board number, as players see it. */
  number: number;
  hostColor: Color;
  /** Clock keys of the host's and the friend's clock on this board. */
  hostClock: string;
  friendClock: string;
  initialFen: string;
  fen: string;
  turn: Color;
  moves: StandardMove[];
  lastMove: { from: string; to: string } | null;
  check: boolean;
  drawOffer: Color | null;
  drawOfferId: number | null;
  canAbort: boolean;
  /** UCI moves the viewer may play on this board now; empty unless it's their turn here. */
  legalMoves: string[];
  outcome: { result: GameResult | null; termination: Termination } | null;
}

export interface SimulView {
  boards: SimulBoardView[];
  /** 'host', 'friend' (playing `yourBoard`) or null for spectators. */
  role: 'host' | 'friend' | null;
  yourBoard: string | null;
  /** Points so far from finished boards: a win is 1, a draw ½ each. Aborted boards don't count. */
  score: SimulScore;
}

export interface SimulScore {
  host: number;
  friends: number;
}

/** True while the board is on and waiting for the host's move. */
export const waitsForHost = (board: Pick<SimulBoardView, 'outcome' | 'turn' | 'hostColor'>): boolean =>
  board.outcome === null && board.turn === board.hostColor;

/** Points per side from finished boards. */
export function simulScore(boards: readonly { hostColor: Color; outcome: { result: GameResult | null } | null }[]): SimulScore {
  const score = { host: 0, friends: 0 };
  for (const b of boards) {
    const result = b.outcome?.result;
    if (!result) continue;
    if (result === '1/2-1/2') {
      score.host += 0.5;
      score.friends += 0.5;
    } else if ((result === '1-0') === (b.hostColor === 'white')) score.host += 1;
    else score.friends += 1;
  }
  return score;
}

/** 3.5 as "3½", 0.5 as "½". */
export function formatPoints(points: number): string {
  const whole = Math.floor(points);
  const half = points - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
}

/** "Host 3½ – 1½". */
export const simulScoreLine = (score: SimulScore): string => `Host ${formatPoints(score.host)} – ${formatPoints(score.friends)}`;

declare module '../sessions' {
  interface ModeConfigs {
    simul: SimulConfig;
  }
  interface ModeCommands {
    simul: SimulCommand;
  }
  interface ModeViews {
    simul: SimulView;
  }
}
