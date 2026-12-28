import { z } from 'zod';
import type { GameResult, Termination } from './games';
import type { PublicUser } from './users';

/** chess.com usernames: 3-25 letters, digits, `_` or `-`. */
export const CHESSCOM_USERNAME = /^[A-Za-z0-9_-]{3,25}$/;

export const chesscomUsernameSchema = z.string().regex(CHESSCOM_USERNAME, 'Not a valid chess.com username');

/** First month chess.com has game archives for. */
export const CHESSCOM_FIRST_YEAR = 2007;

export const chesscomUsernameInputSchema = z.object({ username: chesscomUsernameSchema });
export type ChesscomUsernameInput = z.infer<typeof chesscomUsernameInputSchema>;

/** The account to check. Optional only for clients from the previous release, which send nothing. */
export const chesscomLinkVerifyInputSchema = chesscomUsernameInputSchema.optional();

export const chesscomMonthInputSchema = z.object({
  username: chesscomUsernameSchema,
  year: z.number().int().min(CHESSCOM_FIRST_YEAR).max(9999),
  month: z.number().int().min(1).max(12),
});
export type ChesscomMonthInput = z.infer<typeof chesscomMonthInputSchema>;

export const chesscomImportInputSchema = chesscomMonthInputSchema.extend({
  /** chess.com game page, as listed by `chesscom.games`. */
  url: z.url().max(300),
});
export type ChesscomImportInput = z.infer<typeof chesscomImportInputSchema>;

export type ChesscomTimeClass = 'rapid' | 'blitz' | 'bullet' | 'daily';

export interface ChesscomRating {
  rating: number;
  best: number | null;
  win: number;
  loss: number;
  draw: number;
}

export interface ChesscomPlayer {
  /** As shown on chess.com (case preserved). */
  username: string;
  title: string | null;
  /** chess.com profile page. */
  url: string;
  /** Same-origin avatar proxy path; null when the player has no avatar. */
  avatarUrl: string | null;
  joinedAt: number | null;
  lastOnlineAt: number | null;
  ratings: Partial<Record<ChesscomTimeClass, ChesscomRating>>;
  puzzleRushBest: number | null;
  tacticsHighest: number | null;
}

export interface ChesscomMonth {
  year: number;
  month: number;
}

export interface ChesscomGameSide {
  username: string;
  rating: number;
}

export interface ChesscomGameSummary {
  url: string;
  white: ChesscomGameSide;
  black: ChesscomGameSide;
  result: GameResult | null;
  termination: Termination;
  timeClass: ChesscomTimeClass;
  /** chess.com notation: "600", "180+2", "1/86400". */
  timeControl: string;
  rated: boolean;
  endedAt: number;
  eco: string | null;
  opening: string | null;
  /** Only standard chess can be imported (no variants). */
  importable: boolean;
  /** Rok game id when the caller already imported it. */
  importedId: string | null;
}

export interface ChesscomGamesPage extends ChesscomMonth {
  /** Newest first. */
  games: ChesscomGameSummary[];
}

export interface ChesscomImportResult {
  id: string;
  /** True when the caller imported this game before and the old copy is returned. */
  existing: boolean;
}

export interface ChesscomPendingLink {
  username: string;
  /** Put this in the chess.com profile Location field. It never changes for the same user and account. */
  code: string;
}

export interface ChesscomLink {
  username: string;
  linkedAt: number;
}

export interface ChesscomLinkStatus {
  linked: ChesscomLink | null;
  pending: ChesscomPendingLink | null;
}

export interface WinLossRecord {
  games: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface ProfileActivity {
  /** Games the user played or saved, all time. */
  total: number;
  last7Days: number;
  last30Days: number;
  lastPlayedAt: number | null;
}

export interface ProfileSummary {
  user: PublicUser;
  chesscom: ChesscomLink | null;
  /** Decided or drawn games on Rok against other people. */
  vsPeople: WinLossRecord;
  /** The same, only games played in the Discord server the viewer is in now; null outside one. */
  vsPeopleHere: WinLossRecord | null;
  /** Decided or drawn games on Rok against the computer. */
  vsComputer: WinLossRecord;
  activity: ProfileActivity;
}
