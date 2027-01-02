import { z } from 'zod';
import type { Color, TimeControl } from './games';
import { standardConfigSchema } from './modes/standard';
import { roomRefSchema } from './rooms';
import type { PublicUser } from './users';

export type TournamentFormat = 'arena' | 'roundRobin';

/**
 * waiting: created, not started (arena with a start delay starts by itself).
 * running: games are being paired. finishing: arena time is up, the last games are being played.
 * finished: final standings.
 */
export type TournamentStatus = 'waiting' | 'running' | 'finishing' | 'finished';

export const ARENA_MINUTES = { min: 10, max: 120 } as const;
export const ARENA_MAX_START_DELAY_MINUTES = 60;
export const ROUND_ROBIN_PLAYERS = { min: 3, max: 10 } as const;

/** The community of the Open Arena: no server or room, everyone may join. */
export const OPEN_COMMUNITY = 'everyone';
/** The daily Open Arena. */
export const OPEN_ARENA = { hourUtc: 18, durationMinutes: 60, timeControl: { initialMs: 180_000, incrementMs: 2_000 } } as const;

/** Arena points (lichess): a win is 2, a draw 1; on fire (two wins in a row) both count double. */
export const ARENA_POINTS = { win: 2, draw: 1, loss: 0 } as const;

const timeControlSchema = standardConfigSchema.shape.timeControl.unwrap();
const nameSchema = z.string().trim().min(1).max(40).optional();

export const createTournamentSchema = z.discriminatedUnion('format', [
  z.object({
    format: z.literal('arena'),
    room: roomRefSchema,
    name: nameSchema,
    timeControl: timeControlSchema,
    durationMinutes: z.number().int().min(ARENA_MINUTES.min).max(ARENA_MINUTES.max),
    /** 0: the host starts it. */
    startDelayMinutes: z.number().int().min(0).max(ARENA_MAX_START_DELAY_MINUTES),
  }),
  z.object({
    format: z.literal('roundRobin'),
    room: roomRefSchema,
    name: nameSchema,
    timeControl: timeControlSchema,
    /** Room members who play, in seed order. The host may or may not be one of them. */
    playerIds: z
      .array(z.string().min(1).max(32))
      .min(ROUND_ROBIN_PLAYERS.min)
      .max(ROUND_ROBIN_PLAYERS.max)
      .refine((ids) => new Set(ids).size === ids.length, 'Pick each player once'),
  }),
]);
export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;

export type ArenaResult = 'win' | 'draw' | 'loss';

/** One scored arena game on a player's sheet. */
export interface ArenaSheetEntry {
  result: ArenaResult;
  points: number;
  /** Scored while on fire (doubled). */
  fire: boolean;
}

export interface StandingRow {
  rank: number;
  user: PublicUser;
  points: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Arena: two wins in a row, so the next game scores double. */
  onFire: boolean;
  /** Arena: scored games, oldest first. */
  sheet: ArenaSheetEntry[];
  /** Round robin tiebreak. */
  sonnebornBerger: number;
  paused: boolean;
  withdrawn: boolean;
  /** The game they're playing right now. */
  sessionId: string | null;
}

/**
 * How a pairing ended. 'white'/'black'/'draw' as on the board ('white' means white won);
 * 'doubleForfeit': both lose (neither showed up); 'aborted' games don't count; 'bye' is a round
 * robin round off. `forfeit` marks results decided by the tournament, not the board.
 */
export type PairingResult = 'white' | 'black' | 'draw' | 'doubleForfeit' | 'aborted' | 'bye';

export interface PairingView {
  id: string;
  /** Round robin round (1-based); 0 in an arena. */
  round: number;
  white: PublicUser;
  /** Null for a bye. */
  black: PublicUser | null;
  sessionId: string | null;
  result: PairingResult | null;
  forfeit: boolean;
  startedAt: number;
  endedAt: number | null;
}

export interface TournamentYou {
  joined: boolean;
  paused: boolean;
  withdrawn: boolean;
  /** Your game in progress. */
  sessionId: string | null;
  /** Round robin: your game next round (opponent null: a bye), null when none is left. */
  next: { round: number; opponent: PublicUser | null; color: Color | null } | null;
}

/** Standings rows a tournament view lists from the top; your own row comes along when it's further down. */
export const STANDINGS_WINDOW = 50;
/** Newest pairings a tournament view lists. */
export const PAIRINGS_WINDOW = 20;

export interface TournamentView {
  id: string;
  format: TournamentFormat;
  name: string;
  status: TournamentStatus;
  /** Whose tournament it is (`RoomSnapshot.communityId`): any room there can join and play. */
  communityId: string;
  host: PublicUser;
  timeControl: TimeControl;
  /** Arena only. */
  durationMinutes: number | null;
  /** When an arena starts by itself; null if the host starts it. */
  startsAt: number | null;
  startedAt: number | null;
  /** Arena: no new pairings after this. */
  endsAt: number | null;
  endedAt: number | null;
  /** Round robin: the round being played (1-based), 0 before the start. */
  round: number;
  totalRounds: number;
  /**
   * The top STANDINGS_WINDOW rows, then your row and its neighbours when you're further down (their `rank`
   * says where). The rest: `tournaments.standings`.
   */
  standings: StandingRow[];
  /** Everyone who joined, withdrawn included (the length of the full standings). */
  playerCount: number;
  /** Players still in. */
  activeCount: number;
  /** The PAIRINGS_WINDOW newest pairings, newest first. The rest: `tournaments.pairings`. */
  pairings: PairingView[];
  /** Every pairing so far, byes included. */
  pairingCount: number;
  /** Null for spectators who aren't signed in. */
  you: TournamentYou | null;
  serverNow: number;
  createdAt: number;
}

export const standingsPageSchema = z.object({
  id: z.string().min(1).max(32),
  offset: z.number().int().min(0),
  limit: z.number().int().min(1).max(100),
  /** Part of a player's name; empty lists everyone. */
  query: z.string().trim().max(40),
});

export const pairingsPageSchema = z.object({
  id: z.string().min(1).max(32),
  /** Pairings to skip, newest first. */
  offset: z.number().int().min(0),
  limit: z.number().int().min(1).max(100),
});

/** A page of standings rows (matching `query`, in rank order) or of pairings (newest first). */
export interface TournamentPage<T> {
  rows: T[];
  /** How many match in all. */
  total: number;
}

/** Your part of a tournament, sent the moment it changes: what `TournamentFollower` jumps on. */
export interface TournamentMyGame {
  sessionId: string | null;
  next: TournamentYou['next'];
}

/** Players a tournament summary shows as avatars. */
export const SUMMARY_PLAYERS_PREVIEW = 5;

/** A tournament as listed in a room. */
export interface TournamentSummary {
  id: string;
  format: TournamentFormat;
  name: string;
  status: TournamentStatus;
  host: PublicUser;
  timeControl: TimeControl;
  /** The first SUMMARY_PLAYERS_PREVIEW players still in, for avatars. */
  players: PublicUser[];
  /** Players still in. */
  playerCount: number;
  /** You play in it (and haven't withdrawn). */
  joined: boolean;
  startsAt: number | null;
  endsAt: number | null;
  round: number;
  totalRounds: number;
  /** Top three once finished. */
  podium: PublicUser[];
  createdAt: number;
}

declare module './rooms' {
  interface RoomSections {
    tournaments: TournamentSummary[];
  }
}
