import { z } from 'zod';
import type { Color, Termination } from './games';
import type { MoveQuality, QuestStars } from './quest';
import type { PublicUser } from './users';

/** A player may make at most this many moves; not winning by then is a fail. Leaves room to play every win to mate. */
export const DAILY_MAX_MOVES = 100;

export type DailyStatus = 'playing' | 'won' | 'failed';

/**
 * How an attempt ended. Wins: 'checkmate', or 'computer-resigned' in quests
 * from when the computer still gave up.
 * Fails: 'checkmated', 'draw', 'resigned' (you gave up) or 'move-limit'.
 */
export type DailyEnding = 'checkmate' | 'computer-resigned' | 'checkmated' | 'draw' | 'resigned' | 'move-limit';

export interface DailyAttemptView {
  /** Daily number (#1 = launch day). An attempt counts for the day it was started on. */
  number: number;
  /** UTC date of that day, YYYY-MM-DD. */
  date: string;
  /** A run after the one that counted: no stars on boards, streaks or Discord posts. */
  practice: boolean;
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
  startedAt: number;
  endedAt: number | null;
  /** Stored game (replay and review) once finished. */
  gameId: string | null;
  /** 0 for a miss; for a win null until the server has checked the moves (as `quality`). Null while playing. */
  stars: QuestStars | null;
  /** Your average move accuracy, 0-100; null like `quality`, and for quests from before it was kept. */
  accuracy: number | null;
  /**
   * One label per player move, worked out by the server's engine after the attempt ends; null
   * while playing and until that background check is done (usually seconds).
   */
  quality: MoveQuality[] | null;
  /**
   * The bot's winning chances, 0-100: at the start, then after each of your moves. Null like `accuracy`:
   * nothing says how you're doing while you play.
   */
  botHealth: number[] | null;
}

export interface DailyToday {
  number: number;
  date: string;
  /** Start position; you are to move. */
  fen: string;
  color: Color;
  level: number;
  /** Your attempt at today's challenge; null when signed out or not started. */
  myAttempt: DailyAttemptView | null;
  /** The newest attempt from an earlier day that is still in progress. It counts for its own day and doesn't hold up today's. */
  unfinished: DailyAttemptView | null;
  /** Your practice run of today's quest that is still in progress. */
  practice: DailyAttemptView | null;
  /** Days played in a row, win or lose. A day still in progress doesn't break it. 0 when signed out. */
  streak: number;
  freeze: DailyFreeze;
  /** Milliseconds until the next challenge (UTC midnight). */
  nextInMs: number;
  /** Quests you have started, ever (0 when signed out): 0 shows the first-time welcome. */
  questsPlayed: number;
}

/** The streak freeze: it covers one missed day, and playing earns the next one. */
export interface DailyFreeze {
  ready: boolean;
  /** Days to play until the next one; 0 while one is ready. */
  daysToGo: number;
}

/** One day's quest, today's or an older one, with your runs of it. */
export interface DailyQuestView {
  number: number;
  date: string;
  /** Start position; you are to move. */
  fen: string;
  color: Color;
  level: number;
  /** Your run that counts; null when you never started it on its day. */
  first: DailyAttemptView | null;
  /** Your newest practice run. */
  practice: DailyAttemptView | null;
}

export interface DailyMoveResult extends DailyAttemptView {
  /** The computer's answer (UCI), or null if the game ended before it moved. */
  reply: string | null;
  /** Your streak after this move (changes when the attempt ends). */
  streak: number;
}

/** How a finished attempt went; only shown once the viewer finished that day too. */
export interface DailyEntryResult {
  ending: DailyEnding;
  playerMoves: number;
  timeMs: number;
  /** Null until the server has checked a win's moves. */
  stars: QuestStars | null;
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

/** Days in a row on which at least one member of a Discord server played the quest, win or lose. */
export interface DailyServerStreak {
  days: number;
  /** First day of the run, YYYY-MM-DD; null when `days` is 0. */
  since: string | null;
  /** Someone in the server already finished today's quest. */
  playedToday: boolean;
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

export type DailyDayState = 'won' | 'failed' | 'playing' | 'missed' | 'frozen' | 'today';

export interface DailyHistoryDay {
  number: number;
  date: string;
  /** 'today' = today's quest, not started yet; 'missed' = a past day you never started, 'frozen' = one a streak freeze covered. */
  state: DailyDayState;
  /** null unless finished, and until the server has checked a win's moves. */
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
    freeze: DailyFreeze;
  };
  /** Newest first, one per daily number from today back. */
  days: DailyHistoryDay[];
}

/** Which attempt a command is for: the daily number of the attempt on screen, so an old tab can't touch a newer attempt. */
const attemptNumber = z.number().int().min(1);

/** One of your runs: the first one of that day, which counts, or your latest practice run. */
export const dailyRunInputSchema = z.object({ number: attemptNumber, practice: z.boolean().default(false) });
export type DailyRunInput = z.infer<typeof dailyRunInputSchema>;

export const dailyMoveInputSchema = dailyRunInputSchema.extend({
  uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Moves look like e2e4 or e7e8q'),
  /** Moves already played (`moves.length` of the attempt you see), so stale moves are rejected. */
  ply: z.number().int().min(0).max(1000),
});
export type DailyMoveInput = z.infer<typeof dailyMoveInputSchema>;

/** Which day's quest to look at or practice. */
export const dailyQuestInputSchema = z.object({ number: attemptNumber });

export const dailyReminderInputSchema = z.object({ on: z.boolean() });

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
  days: z.number().int().min(1).max(2000).optional(),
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
