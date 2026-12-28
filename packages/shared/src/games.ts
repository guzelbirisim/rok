import { z } from 'zod';
import type { QuestStars } from './quest';
import type { PublicUser } from './users';

export type Color = 'white' | 'black';

/** Who sat on one side of a stored game. */
export type PlayerInfo =
  | { kind: 'user'; user: PublicUser }
  | { kind: 'ai'; level: number }
  | { kind: 'team'; name: string; members: PublicUser[] }
  | { kind: 'external'; name: string; rating?: number; site?: string };

export type GameResult = '1-0' | '0-1' | '1/2-1/2';

export const TERMINATIONS = [
  'checkmate',
  'resign',
  'timeout',
  'stalemate',
  'agreement',
  'insufficient',
  'threefold',
  'fifty-move',
  'abandoned',
  'aborted',
  'move-limit',
  'unknown',
] as const;
export type Termination = (typeof TERMINATIONS)[number];

/** Where a stored game came from. */
export type GameOrigin = 'live' | 'computer' | 'import' | 'daily';

export interface TimeControl {
  initialMs: number;
  incrementMs: number;
}

export interface GameSource {
  site: 'chess.com' | 'lichess' | 'pgn';
  url?: string;
}

/**
 * A finished (or abandoned) standard-chess game kept for replays, review and sharing.
 * Live games are sessions; when a standard-board session ends it is recorded here.
 */
export interface GameRecord {
  id: string;
  /** Session mode that produced it: 'standard', 'handbrain', or a retired one like 'vote'. */
  mode: string;
  origin: GameOrigin;
  white: PlayerInfo;
  black: PlayerInfo;
  timeControl: TimeControl | null;
  initialFen: string;
  /** UCI moves, e.g. ["e2e4", "e7e5", "e7e8q"]. */
  moves: string[];
  /** Milliseconds each move took, parallel to `moves`; null when unknown. */
  moveTimes: number[] | null;
  result: GameResult | null;
  termination: Termination;
  source: GameSource | null;
  /** Live session it came from, if any. */
  sessionId: string | null;
  guildId: string | null;
  createdAt: number;
  endedAt: number;
  /** Extra facts some modes keep (Chaos: its mutators); absent or null for most games. */
  meta?: GameMeta | null;
  /**
   * The mode's own replay data, for games `initialFen` + `moves` can't replay with chess.js
   * (Chaos, Bughouse, 4 Player Chess). Absent on standard games and on games stored before replays existed.
   */
  replay?: GameReplay | null;
}

/**
 * Replay data a mode stores with a finished game: where it started and every move, in its own shapes.
 * Each mode types its payloads by augmenting `ModeReplays`, and reads them back in its web `ReplayView`.
 */
export interface GameReplay<Start extends ReplayValue = ReplayValue, Move extends ReplayValue = ReplayValue> {
  /** The mode's format version. Bump it when `start` or `move` change shape, and keep reading the old ones. */
  version: number;
  /** Whatever sets up the first position (a config and armies, the boards' FENs). */
  start: Start;
  moves: ReplayMove<Move>[];
}

export interface ReplayMove<Move extends ReplayValue = ReplayValue> {
  /** Who played it: a seat id of the mode (or a board's seat, an army). */
  by: string;
  move: Move;
  /** Milliseconds since the first position was on the board. */
  at: number;
}

/** What a replay payload can be. Never undefined, so a payload stays a required field across tRPC's JSON. */
export type ReplayValue = object | string | number | boolean | null;

/**
 * Each mode's replay type, keyed by ModeId. A mode's shared file adds its own:
 *
 *   declare module '../games' {
 *     interface ModeReplays { chaos: GameReplay<ChaosReplayStart, ChaosReplayMove> }
 *   }
 */
// biome-ignore lint/suspicious/noEmptyInterface: augmented by modes
export interface ModeReplays {}

/** The replay a mode stores: its `ModeReplays` entry, or an untyped one for modes without. */
export type ReplayOf<M extends string> = M extends keyof ModeReplays ? ModeReplays[M] : GameReplay;

/** One seat of a game with more than two players, and who sat there. */
export interface GameSeat {
  seat: string;
  /** Seats with the same team won or lost together. */
  team: string;
  player: PlayerInfo;
}

/**
 * Mode-specific facts about a stored game. A Chaos game is not standard chess: its `initialFen`
 * uses the engine's FEN (guest letters) and its `moves` are engine move ids, so chess.js can't replay it.
 */
export interface GameMeta {
  chaos?: {
    variant: string;
    guests: boolean;
    fog: boolean;
    draft: boolean;
    /** For the history row: "Chaos · Atomic + Fog". */
    label: string;
    /** The session's result reason ('king-captured', 'explosion', ...); `termination` is the nearest classic one or 'unknown'. */
    reason: string;
  };
  /**
   * Games with more than two players (Bughouse, 4 Player Chess): every seat with its team and player.
   * Everyone listed gets the game in their history. `white` and `black` then hold the two teams (or two of the players).
   */
  seats?: GameSeat[];
  /** Teams that won (the session result's winners), empty for a draw: `result` only knows white and black. */
  winners?: string[];
  /** The session's result reason ('checkmate', 'timeout', ...) when `termination` can't say it. */
  reason?: string;
  /** Daily quest games: the stars the run earned (null until a win's moves are checked), and whether it was only practice. */
  quest?: { stars: QuestStars | null; practice?: boolean };
  /**
   * Help each side used (the estimated rating counts such games less). Absent on games stored before it
   * was recorded and on saves from older clients; a side missing from it used none that was recorded.
   */
  assists?: Partial<Record<Color, GameAssists>>;
}

/** Help one side used in a game: hints shown, and takebacks they asked for and got. */
export interface GameAssists {
  hints: number;
  takebacks: number;
}

export interface GameSummary {
  id: string;
  mode: string;
  origin: GameOrigin;
  white: PlayerInfo;
  black: PlayerInfo;
  timeControl: TimeControl | null;
  result: GameResult | null;
  termination: Termination;
  moveCount: number;
  endedAt: number;
  meta?: GameMeta | null;
}

export const playerInputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('me') }),
  z.object({ kind: z.literal('ai'), level: z.number().int().min(1).max(20) }),
  z.object({
    kind: z.literal('external'),
    name: z.string().min(1).max(100),
    rating: z.number().int().min(0).max(4000).optional(),
    site: z.string().max(40).optional(),
  }),
]);

/** Save a game that was not played on the server (vs the in-browser computer, or a PGN). */
export const saveGameInputSchema = z.object({
  origin: z.enum(['computer', 'import']),
  pgn: z.string().min(1).max(200_000),
  white: playerInputSchema,
  black: playerInputSchema,
  termination: z.enum(TERMINATIONS).optional(),
  moveTimes: z.array(z.number().int().min(0)).max(2000).nullable().optional(),
  source: z
    .object({ site: z.enum(['chess.com', 'lichess', 'pgn']), url: z.url().max(500).optional() })
    .nullable()
    .optional(),
  /**
   * The client's own id for this game. Saving again with the same id (a retry, a second tab)
   * returns the first saved record instead of storing a copy.
   */
  clientId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{8,64}$/)
    .optional(),
  /** Computer games: help the player used. Optional, so older clients keep saving. */
  assists: z.object({ hints: z.number().int().min(0).max(9999), takebacks: z.number().int().min(0).max(9999) }).optional(),
});
export type SaveGameInput = z.infer<typeof saveGameInputSchema>;
