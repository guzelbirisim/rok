import type { PublicUser } from './users';

/**
 * Per-mode contracts. Each mode augments these maps from its own shared file, keyed by mode id:
 *
 *   declare module '../sessions' {
 *     interface ModeConfigs { standard: StandardConfig }
 *     interface ModeCommands { standard: StandardCommand }
 *     interface ModeViews { standard: StandardView }
 *   }
 */
// biome-ignore lint/suspicious/noEmptyInterface: augmented by modes
export interface ModeConfigs {}
// biome-ignore lint/suspicious/noEmptyInterface: augmented by modes
export interface ModeCommands {}
// biome-ignore lint/suspicious/noEmptyInterface: augmented by modes
export interface ModeViews {}

export type ModeId = keyof ModeConfigs & keyof ModeCommands & keyof ModeViews & string;

/** A mode plus its settings: what a challenge, a table or a rematch starts. */
export type ModeSetup = { [M in ModeId]: { mode: M; config: ModeConfigs[M] } }[ModeId];

/** Any mode's command; the server validates it against the session's mode. */
export type ModeCommand = ModeCommands[ModeId];

/** waiting: a table filling its seats. active: being played. finished/aborted: over. */
export type SessionStatus = 'waiting' | 'active' | 'finished' | 'aborted';

/**
 * How a session ended. `winners` are team ids (empty for a draw or an abort).
 * `reason` is mode-defined, e.g. 'checkmate', 'resign', 'timeout', 'agreement', 'abandoned', 'aborted'.
 * `values`: numbers the reason's words need, e.g. Simul's 'simul-score' with `{ host, friends }` points.
 */
export interface SessionResult {
  kind: 'win' | 'draw' | 'aborted';
  winners: string[];
  reason: string;
  values?: Record<string, number>;
}

export interface SeatView {
  id: string;
  /** Seats with the same team win or lose together. */
  team: string;
  /** Mode-defined, e.g. 'player', 'hand', 'brain'. */
  role: string;
  label: string;
  /** Key into `SessionView.clocks` for this seat. */
  clock: string;
  user: PublicUser | null;
  /** Tables only: the player said they're ready to start. */
  ready: boolean;
  /** The occupant has the game open right now. */
  connected: boolean;
}

export interface ClockView {
  /** Remaining time sampled at `SessionView.serverNow`. */
  remainingMs: number;
  running: boolean;
}

export interface RematchView {
  /** Players who asked for a rematch. Everyone who played has to ask. */
  requestedBy: string[];
  /** Players who left; no rematch is possible once anyone has. */
  left: string[];
  /** Set once everyone agreed: the new session to move to. */
  nextSessionId: string | null;
}

/**
 * A clock ran out and the game is paused (Classic, Hand and brain, Bughouse; never tournaments). The
 * would-be winners take the win or let the flagged side keep playing; nobody can move meanwhile.
 */
export interface FlagPendingView {
  /** Clock key that ran out. */
  flagged: string;
  /** Teams that may answer; the first answer counts. */
  decidedBy: string[];
  /** Server time the winners take the win if nobody answered. */
  deadlineAt: number;
}

/** The latest "+30 s" a player gave their opponent. `id` grows with every gift, so each one toasts once. */
export interface TimeGiftView {
  id: number;
  from: PublicUser;
  /** Clock key that got the time. */
  clock: string;
  at: number;
}

interface SessionViewBase {
  id: string;
  status: SessionStatus;
  /** Bumped on every change; send it back with commands. */
  rev: number;
  roomId: string | null;
  /** Tables: who may start the game. */
  hostId: string | null;
  seats: SeatView[];
  /** Seats the viewer occupies (empty for spectators). */
  yourSeats: string[];
  /** Null for untimed games. */
  clocks: Record<string, ClockView> | null;
  /** Set while a flag waits for the winners' answer; every clock is stopped. */
  flagPending: FlagPendingView | null;
  /** The clock this viewer's "+30 s" button gives time to; null when they can't give time right now. */
  giveTimeTo: string | null;
  /** The latest gift of time in this game, for the toast. */
  timeGift: TimeGiftView | null;
  /** Server time the view was made; count running clocks down from here. */
  serverNow: number;
  result: SessionResult | null;
  rematch: RematchView;
  /** Stored games for replay, once the session is over. */
  gameIds: string[];
  /** The session this one is a rematch of. */
  previousSessionId: string | null;
  /** The tournament this game was paired in. */
  tournamentId: string | null;
  /** Waiting tables: why the seated players can't start yet (too few, an empty team); null once they can. Ready checks aside. */
  startProblem: string | null;
  /**
   * Projection sequence: grows with every change watchers are told about, presence included (which
   * doesn't bump `rev`), and across server restarts. Keep the view with the highest seq.
   */
  seq: number;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
}

export interface SessionViewOf<M extends ModeId> extends SessionViewBase {
  mode: M;
  config: ModeConfigs[M];
  /** The mode's own projection for this viewer; null while a table is waiting. */
  game: ModeViews[M] | null;
}

/** One viewer's full picture of a session. Narrow on `mode`. */
export type SessionView = { [M in ModeId]: SessionViewOf<M> }[ModeId];

export interface SessionSeatSummary {
  id: string;
  team: string;
  label: string;
  user: PublicUser | null;
}

interface SessionSummaryBase {
  id: string;
  status: SessionStatus;
  hostId: string | null;
  seats: SessionSeatSummary[];
  /** Set when an accepted challenge started this session, so the challenger can follow it. */
  challengeId: string | null;
  createdAt: number;
  startedAt: number | null;
}

/** A session as listed in a room. */
export type SessionSummary = { [M in ModeId]: SessionSummaryBase & { mode: M; config: ModeConfigs[M] } }[ModeId];
