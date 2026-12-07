import type { GameRecord, PublicUser, SessionResult, TimeControl } from '@rok/shared';
import type { ZodType } from 'zod';
import type { ChessEngine } from '../engine/engine';

/** Text a player reads about why a table can't start yet, translated where it's shown. */
export interface StartProblem {
  text: string;
  values?: Record<string, string | number>;
}

/** One seat a mode offers. Seats on the same team win or lose together. */
export interface SeatSpec {
  id: string;
  team: string;
  /** Mode-defined, e.g. 'player', 'hand', 'brain'. */
  role: string;
  /**
   * English text players read, translated per viewer when the view is built: write it as a literal
   * marked for extraction (an i18n comment in front, like UserError) with its values in `labelValues`.
   */
  label: string;
  labelValues?: Record<string, string | number>;
  /** Clock key this seat plays on; seats may share a clock. */
  clock: string;
}

/** Who sits where. Persisted with the session. */
export interface SeatAssignment {
  seatId: string;
  user: PublicUser | null;
  ready: boolean;
}

/** The user a command or view is for, with the seats they occupy in this session. */
export interface Actor {
  userId: string;
  seatIds: string[];
  /** Set only for SYSTEM_ACTOR: the server applying a mode task's result. Never built from user input. */
  system?: true;
}

/** Who applies a finished task's command (see Mode.task). It sits in no seat. */
export const SYSTEM_ACTOR: Actor = { userId: 'system', seatIds: [], system: true };

/** Time and randomness for modes; never read Date.now() or Math.random() inside a mode. */
export interface ModeContext {
  now: number;
  random(): number;
  /** Seats whose occupant has the game open right now. Absent where presence doesn't apply (unit tests, placing players). */
  connectedSeats?: readonly string[];
  /** The session is a tournament game, where friendly extras (takebacks) are off. Absent outside sessions. */
  tournament?: boolean;
}

/** What a running task gets: an abort signal (the task became stale) and server services. */
export interface TaskContext {
  signal: AbortSignal;
  engine: ChessEngine;
  /** The session the task works for, e.g. as the engine queue owner. */
  sessionId: string;
}

/** Async work the server does for a mode, such as a computer's move. */
export interface ModeTask<Command> {
  /** Identifies the work. A key runs at most once; a result arriving after the key changed is dropped. */
  key: string;
  run(ctx: TaskContext): Promise<Command>;
}

export interface Applied<S> {
  state: S;
  /** Clocks whose turn just ended; each gets its increment if it was running. */
  turnEndedFor?: string[];
}

export type RejectReason = 'illegal' | 'not_your_turn' | 'stale' | 'conflict';

/**
 * Thrown by a mode to refuse a command. The message is shown to the player, in their language: write
 * it as a literal marked for extraction (an i18n comment in front, like UserError), with values in `values`.
 */
export class CommandRejected extends Error {
  readonly reason: RejectReason;
  readonly values: Record<string, string | number> | undefined;

  constructor(reason: RejectReason, message: string, values?: Record<string, string | number>) {
    super(message);
    this.name = 'CommandRejected';
    this.reason = reason;
    this.values = values;
  }
}

/** A finished game for GamesService (replays). Multi-board modes number their boards with `sessionBoard`. */
export type SessionGameRecord = Omit<GameRecord, 'id'> & { sessionBoard?: number };

export interface RecordContext<Config> {
  sessionId: string;
  config: Config;
  seats: SeatAssignment[];
  result: SessionResult;
  guildId: string | null;
  startedAt: number;
  endedAt: number;
}

/** What a board that ends before its session needs for its record: no session result exists yet. */
export type BoardRecordContext<Config> = Omit<RecordContext<Config>, 'result'>;

/**
 * A game mode plugin. The session engine owns seating, clocks, timers, persistence, presence,
 * spectators, rematches and results; a mode only knows its rules.
 *
 * State must be plain JSON (it is persisted) and treated as immutable: return a new object
 * from every transition. Every method is synchronous.
 */
export interface Mode<Config, State, Command, View> {
  readonly id: string;
  readonly configSchema: ZodType<Config>;
  readonly commandSchema: ZodType<Command>;

  seats(config: Config): SeatSpec[];
  /**
   * The seats as the game starts with them (table start, accepted challenge, rematch). Lets one player
   * take several seats, e.g. a 2v1 solo player also taking their team's empty seat. Default: as seated.
   */
  fillSeats?(config: Config, seats: SeatAssignment[]): SeatAssignment[];
  /** Fewest occupied seats a table needs before the host can start. */
  minOccupied(config: Config): number;
  /**
   * Why these occupied seats can't start a game (e.g. a team with nobody on it), or null. Checked with minOccupied.
   * `text` is English marked for extraction (an i18n comment in front, like UserError), with its `values`.
   */
  startProblem?(config: Config, occupiedSeatIds: string[]): StartProblem | null;
  /** Time control per clock key, or null for an untimed game. */
  clocks(config: Config): Record<string, TimeControl> | null;
  /**
   * Seat ids for players starting together (accepted challenge: challenger first). Default: seat order.
   */
  placePlayers?(config: Config, playerCount: number, ctx: ModeContext): string[];
  /** Rematch seating: user per seat (in `seats()` order) from the previous one. Default: everyone moves one seat along. */
  rematchSeats?(config: Config, previous: (string | null)[]): (string | null)[];

  init(config: Config, occupiedSeatIds: string[], ctx: ModeContext): State;
  /**
   * Commands safe at any revision, because the mode checks its own precondition (a move's ply) or
   * they are idempotent. Every other command must carry the session's current `rev`.
   */
  ignoresRev?(command: Command): boolean;
  /** Throws CommandRejected for anything the actor may not do now. */
  apply(state: State, actor: Actor, command: Command, ctx: ModeContext): Applied<State>;

  /** Clock keys that are ticking in this state. */
  runningClocks(state: State): string[];
  /** A mode timer as an absolute time, or null. */
  deadline?(state: State): number | null;
  onDeadline?(state: State, ctx: ModeContext): Applied<State>;
  /** An occupant opened or closed the game; `ctx.connectedSeats` is already current. Null: nothing changes. */
  onPresence?(state: State, ctx: ModeContext): Applied<State> | null;
  /**
   * Async work this state calls for, or null. The engine starts it whenever the key changes (aborting
   * the previous one), also after a restart, and applies its command with SYSTEM_ACTOR through `apply`.
   */
  task?(state: State): ModeTask<Command> | null;
  onFlag(state: State, clock: string, ctx: ModeContext): Applied<State>;
  /**
   * Several clocks ran out at the same instant, e.g. both boards' clocks in bughouse. Without it the
   * engine calls `onFlag` for the first; the others are still out, so they follow if the game goes on.
   */
  onSimultaneousFlags?(state: State, clocks: string[], ctx: ModeContext): Applied<State>;
  /**
   * Opt-in for friendly clocks (never in tournaments): a flag that would win pauses the game, and the
   * winners either take the win or let the flagged side keep playing with fresh time. Players can
   * also give their opponent time. Without it a flag ends the game the way `onFlag` says.
   */
  keepPlaying?: {
    /**
     * The clock a player in `seatId` gives time to: their opponent's (on their own board), or null,
     * also when the game proper hasn't started (a Chaos draft).
     */
    opponentClock(seatId: string, state: State): string | null;
  };
  /** The seat's occupant left (or stayed away while an opponent waited). */
  onAbandon(state: State, seatId: string, ctx: ModeContext): Applied<State>;
  /** After a restart: shift the mode's own timestamps by the downtime so nobody is charged for it. */
  onResume?(state: State, pausedMs: number): State;
  /**
   * Every human occupant has been away for IDLE_MS: end the game (abort if it barely started,
   * otherwise the mode's call). Without it the engine ends the session as aborted, reason 'idle'.
   */
  onIdle?(state: State, ctx: ModeContext): Applied<State>;
  /**
   * The system decided the result (tournament forfeit): return the state marked over, so views stop
   * offering moves. `result(state)` doesn't need to match; the engine stores `result` as given.
   */
  onAdjudicate?(state: State, result: SessionResult, ctx: ModeContext): State;

  result(state: State): SessionResult | null;
  /** The state as `viewer` sees it (null for anonymous). Legal moves only for the viewer's seats. */
  view(state: State, viewer: Actor | null): View;
  /**
   * Finished standard boards to store for replay. Take the outcome from `ctx.result`: it is
   * authoritative and differs from the state when the session was adjudicated or ended idle.
   * Never called for aborted results.
   */
  records?(state: State, ctx: RecordContext<Config>): SessionGameRecord[];
  /**
   * Multi-board modes whose boards end on their own (Simul): each finished board is stored as soon
   * as it ends instead of with the session, and the state notes its game id so views can link to it.
   * `records` must return the same boards (same `sessionBoard`) at the end: storing is idempotent per
   * board, so none is stored twice.
   */
  boardGames?: {
    /** Finished boards with no game id noted yet, each with its `sessionBoard` index. */
    pending(state: State, ctx: BoardRecordContext<Config>): SessionGameRecord[];
    /** The state with each board's stored game id noted, by `sessionBoard`. */
    stored(state: State, gameIds: ReadonlyMap<number, string>): State;
  };
}

/** A mode with its types erased, as the engine and the registry hold it. */
export type AnyMode = Mode<unknown, unknown, unknown, unknown>;

export type ModeRegistry = Readonly<Record<string, AnyMode>>;
