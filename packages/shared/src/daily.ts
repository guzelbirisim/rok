import { z } from 'zod';
import type { Color, Termination } from './games';
import type { MoveQuality, QuestStars } from './quest';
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

/**
 * What the safety net caught: a move that lets the computer force mate ('mate'), throws away a big
 * part of your lead ('blunder'), or ends the game in a draw, which counts as a loss ('draw').
 */
export type DailySafetyCatch = 'mate' | 'blunder' | 'draw';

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
  /** Computer level (AI_LEVELS) faced. */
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
  /** questStars of the attempt: 0 while playing or for a miss. */
  stars: QuestStars;
  /**
   * One label per player move, worked out by the server's engine after the attempt ends; null
   * while playing and until that background check is done (usually seconds).
   */
  quality: MoveQuality[] | null;
  /** The bot's winning chances 0-100 from its last honest look at the position (the "bot health" bar). */
  botHealth: number;
  /**
   * The once-per-quest safety net was used: it stopped a losing move so you could pick another.
   * A win then gets at most 2 stars.
   */
  safetyNetUsed: boolean;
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
  rules: DailyRules;
  /** Your attempt at today's challenge; null when signed out or not started. */
  myAttempt: DailyAttemptView | null;
  /** An attempt from an earlier day that is still in progress. Finish (or resign) it before starting today's. */
  unfinished: DailyAttemptView | null;
  /** Days won in a row. A day still in progress doesn't break it. 0 when signed out. */
  streak: number;
  /** Milliseconds until the next challenge (UTC midnight). */
  nextInMs: number;
  /** Quests you have started, ever (0 when signed out): 0 shows the first-time welcome. */
  questsPlayed: number;
  /** The bot's winning chances 0-100 in the start position. */
  botHealth: number;
}

export interface DailyMoveResult extends DailyAttemptView {
  /** The computer's answer (UCI), or null if the game ended before it moved (or the safety net caught the move). */
  reply: string | null;
  /**
   * Set when the safety net stopped your move: it was not played, the board is as before, and the net
   * is now used. Sending the same move again plays it.
   */
  caught: DailySafetyCatch | null;
  /** Your streak after this move (changes when the attempt ends). */
  streak: number;
}

/** How a finished attempt went; only shown once the viewer finished that day too. */
export interface DailyEntryResult {
  ending: DailyEnding;
  playerMoves: number;
  timeMs: number;
  stars: QuestStars;
  /** One label per player move; null until the server has checked them. */
  quality: MoveQuality[] | null;
  gameId: string | null;
}

export interface DailyLeaderboardEntry {
  /** Place on the board; null while results are hidden. */
  rank: number | null;
  user: PublicUser;
  status: Exclude<DailyStatus, 'playing'>;
  /** null while results are hidden (you haven't finished that day yet). */
  result: DailyEntryResult | null;
}

/** Days in a row on which at least one member of a Discord server cleared the quest. */
export interface DailyServerStreak {
  days: number;
  /** First day of the run, YYYY-MM-DD; null when `days` is 0. */
  since: string | null;
  /** Someone in the server already cleared today's quest. */
  wonToday: boolean;
}

export interface DailyLeaderboard {
  number: number;
  date: string;
  scope: 'guild' | 'global';
  /**
   * Whether you may see results. False until you finished that day (or it is a past day you can no
   * longer play): entries then carry names and status only, in finishing order, with no rank.
   */
  revealed: boolean;
  /** Finished attempts. Revealed: best first (wins, then more stars, then fewer moves, then less time). */
  entries: DailyLeaderboardEntry[];
  /** Your entry, even when outside `entries`; null if you haven't finished that day. */
  me: DailyLeaderboardEntry | null;
  /** People in scope still playing that day (names only; the first 50). */
  playing: PublicUser[];
  /** Everyone in scope who finished that day, cleared or not (`entries` lists the first 50). */
  finishedCount: number;
  /** Of those, how many cleared it. */
  clearedCount: number;
  /** Everyone in scope still playing that day (`playing` lists the first 50). */
  playingCount: number;
  /** The server's streak; null on the global board. */
  serverStreak: DailyServerStreak | null;
}

export interface DailyStarEntry {
  rank: number;
  user: PublicUser;
  /** Stars earned in the period. */
  stars: number;
  /** Quests won in the period. */
  cleared: number;
  /** Quests finished in the period. */
  played: number;
  /** The player's current day streak. */
  streak: number;
}

export interface DailyStarBoard {
  scope: 'guild' | 'global';
  period: 'week' | 'all';
  /** Week: its Monday and Sunday (UTC, YYYY-MM-DD). All time: null. */
  from: string | null;
  to: string | null;
  /** Most stars first, then most wins, then fewer moves in those wins. Today's results count once you finished today. */
  entries: DailyStarEntry[];
  /** Your row, even when outside `entries`; null when you have no finished quest in the period. */
  me: DailyStarEntry | null;
  /** The server's streak; null on the global board. */
  serverStreak: DailyServerStreak | null;
}

export type DailyDayState = 'won' | 'failed' | 'playing' | 'missed' | 'today';

export interface DailyHistoryDay {
  number: number;
  date: string;
  /** 'today' = today's quest, not started yet; 'missed' = a past day you never started. */
  state: DailyDayState;
  /** null unless finished. */
  stars: QuestStars | null;
  ending: DailyEnding | null;
  playerMoves: number | null;
  gameId: string | null;
}

export interface DailyHistory {
  stats: {
    /** Quests finished, ever. */
    quests: number;
    /** Stars earned, ever. */
    stars: number;
    streak: number;
    bestStreak: number;
  };
  /** Newest first, one per daily number from today back. */
  days: DailyHistoryDay[];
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

const scopeSchema = z.enum(['guild', 'global']);

export const dailyLeaderboardInputSchema = z.object({
  scope: scopeSchema,
  /** Which day's board (default today). */
  number: z.number().int().min(1).optional(),
});
export type DailyLeaderboardInput = z.infer<typeof dailyLeaderboardInputSchema>;

export const dailyStarBoardInputSchema = z.object({
  scope: scopeSchema,
  period: z.enum(['week', 'all']),
  /** Week boards only: 0 = this week, 1 = last week, ... */
  weeksAgo: z.number().int().min(0).max(52).optional(),
});
export type DailyStarBoardInput = z.infer<typeof dailyStarBoardInputSchema>;

export const dailyHistoryInputSchema = z.object({
  /** How many days back from today (default 42). */
  days: z.number().int().min(1).max(120).optional(),
});
export type DailyHistoryInput = z.infer<typeof dailyHistoryInputSchema>;

export const dailyRecapUrlInputSchema = z.object({
  number: attemptNumber,
  scope: scopeSchema,
});
export type DailyRecapUrlInput = z.infer<typeof dailyRecapUrlInputSchema>;

/**
 * A day's recap picture for Discord's share dialog, uploaded with the player's own Discord access
 * token (from the Activity sign-in). `scope` as in `dailyRecapUrlInputSchema`.
 */
export const dailyRecapMomentInputSchema = z.object({
  number: attemptNumber,
  scope: scopeSchema,
  accessToken: z.string().min(1).max(512),
});
export type DailyRecapMomentInput = z.infer<typeof dailyRecapMomentInputSchema>;
