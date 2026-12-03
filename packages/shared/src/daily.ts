import { z } from 'zod';
import type { Color, Termination } from './games';
import type { PublicUser } from './users';

/** A player may make at most this many moves; not winning by then is a fail. */
export const DAILY_MAX_MOVES = 60;
/** The computer resigns once its eval is at or below this (pawns, its view), or it sees a forced mate against it... */
export const DAILY_RESIGN_EVAL = -10;
/** ...on this many of its turns in a row. */
export const DAILY_RESIGN_TURNS = 2;

export type DailyStatus = 'playing' | 'won' | 'failed';

/**
 * How an attempt ended. Wins: 'checkmate' (you mated it) or 'computer-resigned'.
 * Fails: 'checkmated', 'draw', 'resigned' (you gave up) or 'move-limit'.
 */
export type DailyEnding = 'checkmate' | 'computer-resigned' | 'checkmated' | 'draw' | 'resigned' | 'move-limit';

export interface DailyAttemptView {
  /** Daily number (#1 = launch day). An attempt counts for the day it was started on. */
  number: number;
  /** UTC date of that day, YYYY-MM-DD. */
  date: string;
  status: DailyStatus;
  ending: DailyEnding | null;
  /** Game termination behind the ending (e.g. 'stalemate' or 'threefold' for a draw). */
  termination: Termination | null;
  /** Start position; the player moves first. */
  initialFen: string;
  /** Position now. */
  fen: string;
  color: Color;
  /** Computer level (1-8) faced. */
  level: number;
  /** Every move so far from `initialFen`, both sides, UCI. Send `moves.length` as `ply` with the next move. */
  moves: string[];
  playerMoves: number;
  /** Your thinking time so far, measured by the server (ms). */
  timeMs: number;
  /** Computer turns in a row it has judged lost; it resigns at DAILY_RESIGN_TURNS. */
  computerLosingTurns: number;
  startedAt: number;
  endedAt: number | null;
  /** Stored game (replay and review) once finished. */
  gameId: string | null;
  /** e.g. "chessdc daily #4 ♟ Won in 23 moves · 4:12 🔥3"; null while playing. */
  shareText: string | null;
}

export interface DailyRules {
  maxMoves: number;
  /** Pawns, from the computer's side. */
  resignEval: number;
  resignTurns: number;
  /** Short lines to show as the rules. */
  lines: string[];
}

export interface DailyToday {
  number: number;
  date: string;
  /** Start position; you are to move. */
  fen: string;
  color: Color;
  level: number;
  /** AI level name, e.g. "Casual". */
  levelName: string;
  /** Rough strength, e.g. "about 800". */
  levelStrength: string;
  /** e.g. "Up a rook" or "Up a knight and 2 pawns". */
  materialEdge: string;
  rules: DailyRules;
  /** Your attempt at today's challenge; null when signed out or not started. */
  myAttempt: DailyAttemptView | null;
  /** An attempt from an earlier day that is still in progress. Finish (or resign) it before starting today's. */
  unfinished: DailyAttemptView | null;
  /** Days won in a row. A day still in progress doesn't break it. 0 when signed out. */
  streak: number;
  /** Milliseconds until the next challenge (UTC midnight). */
  nextInMs: number;
}

export interface DailyMoveResult extends DailyAttemptView {
  /** The computer's answer (UCI), or null if the game ended before it moved. */
  reply: string | null;
  /** Your streak after this move (changes when the attempt ends). */
  streak: number;
}

export interface DailyLeaderboardEntry {
  rank: number;
  user: PublicUser;
  status: Exclude<DailyStatus, 'playing'>;
  ending: DailyEnding;
  playerMoves: number;
  timeMs: number;
  gameId: string | null;
}

export interface DailyLeaderboard {
  number: number;
  date: string;
  scope: 'guild' | 'global';
  /** Best first: wins, then fewer moves, then less time. Finished attempts only. */
  entries: DailyLeaderboardEntry[];
  /** Your entry, even when outside `entries`; null if you haven't finished that day. */
  me: DailyLeaderboardEntry | null;
}

/** Which attempt a command is for: the daily number of the attempt on screen, so an old tab can't touch a newer attempt. */
const attemptNumber = z.number().int().min(1);

export const dailyMoveInputSchema = z.object({
  number: attemptNumber,
  uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Moves look like e2e4 or e7e8q'),
  /** Moves already played (`moves.length` of the attempt you see), so stale moves are rejected. */
  ply: z.number().int().min(0).max(1000),
});
export type DailyMoveInput = z.infer<typeof dailyMoveInputSchema>;

export const dailyResignInputSchema = z.object({ number: attemptNumber });
export type DailyResignInput = z.infer<typeof dailyResignInputSchema>;

export const dailyLeaderboardInputSchema = z.object({
  scope: z.enum(['guild', 'global']),
  /** Which day's board (default today). */
  number: z.number().int().min(1).optional(),
});
export type DailyLeaderboardInput = z.infer<typeof dailyLeaderboardInputSchema>;
