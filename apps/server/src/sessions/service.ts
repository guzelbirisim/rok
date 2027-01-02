import type {
  Locale,
  PublicUser,
  RoomRef,
  SeatView,
  SessionResult,
  SessionStatus,
  SessionSummary,
  SessionView,
  TimeGiftView,
} from '@rok/shared';
import { DEFAULT_LOCALE, roomIdOf } from '@rok/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import type { ChessEngine } from '../engine/engine';
import { i18nFor, UserError } from '../i18n';
import type { DeployState } from '../platform/deploy';
import { captureError } from '../platform/errors';
import type { EventBus } from '../platform/events';
import { newId } from '../platform/ids';
import { type Room, type RoomService, roomGamesTopic } from '../platform/rooms';
import { addTime, advanceClocks, type ClockState, clockViews, initClocks, nextFlag, shiftClocks } from './clocks';
import { type FlagPending, gameSessions, type RematchState, type SessionOrigin, sessionHeartbeat, WINNER_STAYS_SOURCE } from './schema';
import type { TimeSource } from './time';
import {
  type Actor,
  type AnyMode,
  type Applied,
  CommandRejected,
  type ModeContext,
  type ModeRegistry,
  type RejectReason,
  type SeatAssignment,
  type SeatSpec,
  type SessionGameRecord,
  type StartProblem,
  SYSTEM_ACTOR,
} from './types';

export interface SessionFinishedEvent {
  sessionId: string;
  mode: string;
  /** The mode's settings the session was played with. */
  config: unknown;
  roomId: string | null;
  guildId: string | null;
  origin: SessionOrigin;
  seats: { seatId: string; team: string; user: PublicUser | null }[];
  result: SessionResult;
  gameIds: string[];
  endedAt: number;
}

declare module '../platform/events' {
  interface AppEvents {
    /** A session ended. Emitted once, after it is stored; `sessionId` is a stable key for idempotent consumers. */
    'session.finished': SessionFinishedEvent;
    /** A game started with these players: their other open invitations (challenges, table seats) end. */
    'session.started': { sessionId: string; roomId: string | null; userIds: string[] };
    /** A player is out of a game the others play on (they left, or were away too long). */
    'session.left': { userId: string };
  }
}

export const sessionTopic = (sessionId: string) => `session:${sessionId}`;

/** How long a player may have the game closed while an opponent waits before they forfeit. */
export const ABANDON_MS = 2 * 60_000;

/** Everyone in the game away this long: the session ends (see Mode.onIdle). */
export const IDLE_MS = 5 * 60_000;

/** Most games one person can be playing at once; tournament games count but are never refused. */
export const MAX_ACTIVE_SESSIONS = 3;

/**
 * How often the server writes its heartbeat (one row): after a crash, downtime is counted from the
 * last beat, so a running clock gets back at most this much time it had actually used.
 */
export const HEARTBEAT_MS = 5_000;

/** Reason of the result a session gets when everyone stayed away (and the mode has no onIdle). */
export const IDLE_REASON = 'idle';

const IDLE_RESULT: SessionResult = { kind: 'aborted', winners: [], reason: IDLE_REASON };

/** How long the winners of a flag have to answer (modes with `keepPlaying`); then they take the win. */
export const FLAG_DECIDE_MS = 30_000;

/** What "Keep playing" puts on the flagged clock. */
export const KEEP_PLAYING_MS = 2 * 60_000;

/** What one "+30 s" gift adds to the opponent's clock. */
export const GIFT_MS = 30_000;

/** One gift per player this often. */
export const GIFT_COOLDOWN_MS = 3_000;

/**
 * After a restart, running games stay frozen (clocks, mode timers, abandonment) until every player
 * is back, at most this long, so the time it takes to reload the page after an update costs nobody.
 */
export const RECONNECT_GRACE_MS = 60_000;

/** Where finished boards go (GamesService). */
export interface GameRecorder {
  record(input: SessionGameRecord): { id: string };
}

/** Who may play whom (SafetyService), for games that start without a new challenge. */
export interface PlayGuard {
  mayPlayTogether(userIds: readonly string[], outside: boolean): boolean;
  /** Throws for a suspended player. */
  assertMayPlayStrangers(userId: string): void;
}

export interface SessionServiceDeps {
  db: Db;
  events: EventBus;
  rooms: RoomService;
  games: GameRecorder;
  modes: ModeRegistry;
  time: TimeSource;
  random: () => number;
  /** For mode tasks (computer moves). */
  engine: ChessEngine;
  /** Refuses new games while the server drains for a deploy. */
  deploy: DeployState;
  guard: PlayGuard;
}

interface SessionData {
  id: string;
  mode: string;
  status: SessionStatus;
  roomId: string | null;
  guildId: string | null;
  hostId: string | null;
  origin: SessionOrigin;
  config: unknown;
  seats: SeatAssignment[];
  /** Null while a table is waiting. */
  state: unknown;
  clocks: ClockState | null;
  rev: number;
  abandoned: string[];
  result: SessionResult | null;
  rematch: RematchState;
  gameIds: string[];
  /** A flag waiting for the winners' answer; every clock is stopped meanwhile. */
  flagPending: FlagPending | null;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  updatedAt: number;
}

/** A waiting or active session held in memory. */
interface LiveSession {
  data: SessionData;
  mode: AnyMode;
  specs: SeatSpec[];
  /** Occupants without an open watch connection, and since when. */
  awaySince: Map<string, number>;
  timer: unknown;
  /** The mode task for the current key, running or done (see Mode.task). */
  task: { key: string; controller: AbortController } | null;
  /** When each player last gave time, for GIFT_COOLDOWN_MS. */
  giftAt: Map<string, number>;
  /** The latest gift, for everyone's toast; it only matters while people watch, so it isn't stored. */
  lastGift: TimeGiftView | null;
  /** Frozen after a restart until every player is back or `until` (see RECONNECT_GRACE_MS); since when. */
  hold: { since: number; until: number } | null;
}

type DueOutcome = { applied: Applied<unknown>; abandonedSeat?: string } | { endWith: SessionResult } | { pause: FlagPending };

interface DueEvent {
  at: number;
  run(live: LiveSession, ctx: ModeContext): DueOutcome;
}

export interface StartMatchInput {
  mode: string;
  config: unknown;
  /** Players starting together; the mode places them (challenge: challenger first). */
  players: PublicUser[];
  roomId: string | null;
  guildId: string | null;
  origin: SessionOrigin;
}

const REJECT_CODES: Record<RejectReason, 'BAD_REQUEST' | 'FORBIDDEN' | 'CONFLICT'> = {
  illegal: 'BAD_REQUEST',
  not_your_turn: 'FORBIDDEN',
  stale: 'CONFLICT',
  conflict: 'CONFLICT',
};

const notFound = () => new UserError('NOT_FOUND', /*i18n*/ 'Game not found');
const gameOver = () => new UserError('CONFLICT', /*i18n*/ 'This game is over');

/** The room the user is in right now; tables and challenges only happen inside rooms. */
export function memberRoom(rooms: RoomService, userId: string, ref: RoomRef): Room {
  const room = rooms.get(roomIdOf(ref));
  if (!room || !rooms.isMember(room.id, userId)) throw new UserError('FORBIDDEN', /*i18n*/ 'Join the room first');
  return room;
}

/**
 * The live session engine. Every realtime game is a session run by a Mode plugin.
 *
 * Every mutation is synchronous (SQLite writes, mode transitions), so commands on a session are
 * naturally handled one at a time. Each change is written to the database before watchers are told.
 */
export class SessionService {
  private readonly db: Db;
  private readonly events: EventBus;
  private readonly rooms: RoomService;
  private readonly games: GameRecorder;
  private readonly modes: ModeRegistry;
  private readonly time: TimeSource;
  private readonly random: () => number;
  private readonly engine: ChessEngine;
  private readonly deploy: DeployState;
  private readonly guard: PlayGuard;
  private readonly live = new Map<string, LiveSession>();
  /** sessionId → userId → open watch connections. */
  private readonly watchers = new Map<string, Map<string, number>>();
  private readonly unsubscribe: (() => void)[];
  /** sessionId → projection sequence of its latest change (presence included); see SessionView.seq. */
  private readonly seqs = new Map<string, number>();
  /** Starts above any sequence handed out before a restart. */
  private lastSeq = 0;
  private heartbeatTimer: unknown = null;

  constructor(deps: SessionServiceDeps) {
    this.db = deps.db;
    this.events = deps.events;
    this.rooms = deps.rooms;
    this.games = deps.games;
    this.modes = deps.modes;
    this.time = deps.time;
    this.random = deps.random;
    this.engine = deps.engine;
    this.deploy = deps.deploy;
    this.guard = deps.guard;
    for (const [id, mode] of Object.entries(this.modes)) {
      if (mode.id !== id) throw new Error(`Mode registered as ${id} calls itself ${mode.id}`);
    }
    this.unsubscribe = [
      this.events.on('room.closed', ({ roomId }) => this.closeTablesIn(roomId)),
      this.events.on('user.presence', ({ userId, online }) => {
        if (!online) this.standEverywhere(userId);
      }),
    ];
    this.lastSeq = this.time.now() * 1000;
    this.resume();
    this.beat();
  }

  /**
   * Shutdown: settles anything due, saves every live clock (so the next start charges only real
   * downtime), then clears timers, tasks and listeners. Waiting tables are dropped.
   */
  stop(): void {
    if (this.heartbeatTimer !== null) this.time.clearTimeout(this.heartbeatTimer);
    this.heartbeatTimer = null;
    const now = this.time.now();
    for (const live of [...this.live.values()]) {
      // A frozen game's row was saved as of this process's start and nobody played it since: the
      // next start refunds the whole time from there.
      if (live.data.status === 'active' && !live.hold) {
        this.settle(live, now);
        if (this.live.get(live.data.id) === live) this.checkpoint(live, now);
      }
      this.clearTimer(live);
      live.task?.controller.abort();
    }
    this.live.clear();
    for (const off of this.unsubscribe) off();
  }

  // ---------- setup ----------

  /** Validates a mode id and its settings. */
  parseSetup(modeId: string, rawConfig: unknown): { mode: AnyMode; config: unknown } {
    const mode = Object.hasOwn(this.modes, modeId) ? this.modes[modeId] : undefined;
    if (!mode) throw new UserError('BAD_REQUEST', /*i18n*/ "That game mode doesn't exist");
    const parsed = mode.configSchema.safeParse(rawConfig);
    if (!parsed.success)
      throw new UserError('BAD_REQUEST', /*i18n*/ "Those game settings aren't valid", undefined, { cause: parsed.error });
    return { mode, config: parsed.data };
  }

  /** Opens a table in `room` with the host sitting down. Returns the session id. */
  createTable(host: PublicUser, room: Room, modeId: string, rawConfig: unknown, seatId?: string): string {
    this.deploy.assertAccepting();
    const { mode, config } = this.parseSetup(modeId, rawConfig);
    this.assertNotAtTable(host.id);
    this.assertNotPlaying(host.id);
    const specs = mode.seats(config);
    const hostSeat = seatId ?? specs[0]?.id;
    if (!specs.some((s) => s.id === hostSeat)) throw new UserError('BAD_REQUEST', /*i18n*/ "That seat doesn't exist");
    const now = this.time.now();
    const data: SessionData = {
      ...this.blank(modeId, config, room.id, room.guildId, { kind: 'table' }, now),
      status: 'waiting',
      hostId: host.id,
      seats: specs.map((s) => ({ seatId: s.id, user: s.id === hostSeat ? host : null, ready: s.id === hostSeat })),
    };
    this.live.set(data.id, {
      data,
      mode,
      specs,
      awaySince: new Map(),
      timer: null,
      task: null,
      giftAt: new Map(),
      lastGift: null,
      hold: null,
    });
    this.rooms.changed(room.id);
    return data.id;
  }

  /** Starts a session right away with these players (accepted challenge, tournament pairing). */
  startMatch(input: StartMatchInput): string {
    const { mode, config } = this.parseSetup(input.mode, input.config);
    const specs = mode.seats(config);
    const n = input.players.length;
    if (n < mode.minOccupied(config) || n > specs.length) {
      throw new UserError('BAD_REQUEST', /*i18n*/ 'This game needs {min} to {max} players', {
        min: mode.minOccupied(config),
        max: specs.length,
      });
    }
    const placed = mode.placePlayers?.(config, n, this.context(this.time.now())) ?? specs.slice(0, n).map((s) => s.id);
    const problem = mode.startProblem?.(config, placed);
    if (problem) throw new UserError('BAD_REQUEST', problem.text, problem.values);
    const users = specs.map((s) => {
      const index = placed.indexOf(s.id);
      return index === -1 ? null : (input.players[index] ?? null);
    });
    return this.startWith(input.mode, mode, config, users, input.roomId, input.guildId, input.origin);
  }

  // ---------- tables ----------

  sit(user: PublicUser, id: string, seatId: string): void {
    const live = this.waiting(id);
    const d = live.data;
    if (d.roomId && !this.rooms.isMember(d.roomId, user.id)) throw new UserError('FORBIDDEN', /*i18n*/ 'Join the room first');
    const target = d.seats.find((s) => s.seatId === seatId);
    if (!target) throw new UserError('BAD_REQUEST', /*i18n*/ "That seat doesn't exist");
    if (target.user?.id === user.id) return;
    if (target.user) throw new UserError('CONFLICT', /*i18n*/ 'That seat is taken');
    const mine = d.seats.find((s) => s.user?.id === user.id);
    if (!mine) {
      this.assertNotAtTable(user.id);
      this.assertNotPlaying(user.id);
    }
    const hostId = d.hostId ?? user.id;
    const seats = d.seats.map((s) => {
      if (s.seatId === seatId) return { seatId: s.seatId, user, ready: user.id === hostId };
      if (s === mine) return { seatId: s.seatId, user: null, ready: false };
      return s;
    });
    this.updateTable(live, { seats, hostId });
  }

  stand(user: PublicUser, id: string): void {
    const live = this.waiting(id);
    if (!live.data.seats.some((s) => s.user?.id === user.id)) {
      throw new UserError('BAD_REQUEST', /*i18n*/ "You're not sitting at this table");
    }
    this.vacate(live, user.id);
  }

  setReady(user: PublicUser, id: string, ready: boolean): void {
    const live = this.waiting(id);
    if (!live.data.seats.some((s) => s.user?.id === user.id)) {
      throw new UserError('BAD_REQUEST', /*i18n*/ "You're not sitting at this table");
    }
    this.updateTable(live, { seats: live.data.seats.map((s) => (s.user?.id === user.id ? { ...s, ready } : s)) });
  }

  /** The host starts a table once enough players sit and everyone is ready. */
  start(user: PublicUser, id: string): void {
    const live = this.waiting(id);
    const d = live.data;
    if (d.hostId !== user.id) throw new UserError('FORBIDDEN', /*i18n*/ 'Only the host can start the game');
    const problem = this.startProblem(live.mode, d);
    if (problem) throw new UserError('CONFLICT', problem.text, problem.values);
    if (d.seats.some((s) => s.user && !s.ready)) throw new UserError('CONFLICT', /*i18n*/ 'Waiting for everyone to be ready');
    this.assertCanPlay(
      d.seats.flatMap((s) => (s.user ? [s.user] : [])),
      d.origin,
    );
    this.live.delete(id);
    this.activate(live, d.seats, this.time.now());
  }

  /** Why a table's seated players can't start: too few of them, or the mode's own roster rule. */
  private startProblem(mode: AnyMode, data: SessionData): StartProblem | null {
    const occupied = data.seats.filter((s) => s.user).map((s) => s.seatId);
    if (occupied.length < mode.minOccupied(data.config)) return { text: /*i18n*/ 'Waiting for more players' };
    return mode.startProblem?.(data.config, occupied) ?? null;
  }

  // ---------- play ----------

  /** Validates and applies one command; returns the caller's fresh view. */
  command(user: PublicUser, id: string, rev: number, rawCommand: unknown, locale: Locale = DEFAULT_LOCALE): SessionView {
    const live = this.live.get(id);
    if (!live) throw this.load(id) ? gameOver() : notFound();
    if (live.data.status === 'waiting') throw new UserError('CONFLICT', /*i18n*/ "The game hasn't started yet");
    const actor = this.actorOf(live.data, user.id);
    if (actor.seatIds.length === 0) throw new UserError('FORBIDDEN', /*i18n*/ "You're not playing in this game");
    const now = this.time.now();
    // Playing a move means this player is back: a game frozen after a restart goes on.
    this.release(live, now);
    // A flag or abandonment may be due before its timer fired.
    this.settle(live, now);
    if (this.live.get(id) !== live) throw gameOver();
    if (live.data.flagPending) throw new UserError('CONFLICT', /*i18n*/ 'Time ran out, so the game is paused. Wait for the answer.');

    const parsed = live.mode.commandSchema.safeParse(rawCommand);
    if (!parsed.success) throw new UserError('BAD_REQUEST', /*i18n*/ "That move isn't valid", undefined, { cause: parsed.error });
    if (!live.mode.ignoresRev?.(parsed.data) && rev !== live.data.rev) {
      throw new UserError('CONFLICT', /*i18n*/ 'The game changed, try again');
    }
    let applied: Applied<unknown>;
    try {
      applied = live.mode.apply(live.data.state, actor, parsed.data, this.context(now, live));
    } catch (err) {
      if (err instanceof CommandRejected) throw new UserError(REJECT_CODES[err.reason], err.message, err.values);
      throw err;
    }
    this.transition(live, applied, now);
    return this.view(id, user, locale);
  }

  /**
   * Leaving: stand up from a table, forfeit an active game (the mode decides what that means), or
   * say no to a rematch after the game. Spectators have nothing to leave.
   */
  leave(user: PublicUser, id: string): void {
    const live = this.live.get(id);
    if (live?.data.status === 'waiting') {
      if (live.data.seats.some((s) => s.user?.id === user.id)) this.vacate(live, user.id);
      return;
    }
    if (live) {
      const now = this.time.now();
      this.release(live, now);
      this.settle(live, now);
      for (const seat of this.actorOf(live.data, user.id).seatIds) {
        if (this.live.get(id) !== live) return;
        if (live.data.abandoned.includes(seat)) continue;
        this.transition(live, live.mode.onAbandon(live.data.state, seat, this.context(now, live)), now, seat);
      }
      return;
    }
    const data = this.load(id);
    if (!data) throw notFound();
    if (!this.playersOf(data).includes(user.id) || data.rematch.left.includes(user.id)) return;
    this.updateEnded(data, {
      requestedBy: data.rematch.requestedBy.filter((u) => u !== user.id),
      left: [...data.rematch.left, user.id],
      nextSessionId: data.rematch.nextSessionId,
    });
  }

  /** Asks for a rematch; when every player has asked, the new session starts. */
  rematch(user: PublicUser, id: string): { nextSessionId: string | null } {
    if (this.live.has(id)) throw new UserError('CONFLICT', /*i18n*/ 'Finish this game first');
    const data = this.load(id);
    if (!data) throw notFound();
    const players = this.playersOf(data);
    if (!players.includes(user.id)) throw new UserError('FORBIDDEN', /*i18n*/ "You didn't play in this game");
    if (data.origin.kind === 'tournament') throw new UserError('BAD_REQUEST', /*i18n*/ "Tournament games don't have rematches");
    if (data.origin.kind === 'external' && data.origin.source === WINNER_STAYS_SOURCE) {
      throw new UserError('BAD_REQUEST', /*i18n*/ 'In Winner stays the line decides who plays next, so no rematch.');
    }
    if (data.rematch.nextSessionId) return { nextSessionId: data.rematch.nextSessionId };
    const outside = data.roomId === null;
    if (outside) this.guard.assertMayPlayStrangers(user.id);
    // A block or the other's suspension reads the same as them leaving: the reason isn't ours to tell.
    if (data.rematch.left.length > 0 || !this.guard.mayPlayTogether(players, outside)) {
      throw new UserError('CONFLICT', /*i18n*/ 'Someone left, so no rematch this time');
    }
    // Asked for a while ago, someone may have moved on to another game since.
    this.assertNotPlaying(user.id);
    const requestedBy = data.rematch.requestedBy.includes(user.id) ? data.rematch.requestedBy : [...data.rematch.requestedBy, user.id];
    const everyone = players.every((p) => requestedBy.includes(p));
    const busy = everyone && data.seats.find((s) => s.user && this.playingNow(s.user.id))?.user;
    if (busy) throw new UserError('CONFLICT', /*i18n*/ '{name} is in a game right now.', { name: busy.name });
    const nextSessionId = everyone ? this.startRematch(data) : null;
    this.updateEnded(data, { requestedBy, left: data.rematch.left, nextSessionId });
    return { nextSessionId };
  }

  /**
   * A system decision on a running game (tournament forfeit, double forfeit). Anything already due
   * (flags, deadlines, abandonment) settles first and wins if it ends the game. Returns the result
   * actually stored; for a session that was already over, its stored result. session.finished fires
   * once, and the replay record (if any) carries the same result.
   */
  adjudicate(id: string, result: SessionResult): SessionResult {
    const live = this.live.get(id);
    if (!live) {
      const stored = this.load(id)?.result;
      if (!stored) throw notFound();
      return stored;
    }
    if (live.data.status === 'waiting') throw new UserError('CONFLICT', /*i18n*/ "The game hasn't started yet");
    const now = this.time.now();
    this.release(live, now);
    this.settle(live, now);
    if (this.live.get(id) !== live) return this.load(id)?.result ?? result;
    this.endWith(live, result, now);
    return result;
  }

  // ---------- out of time ----------

  /**
   * The winners' answer to a pending flag: take the win (the usual timeout result), or let the
   * flagged side keep playing with KEEP_PLAYING_MS on its clock. The first answer counts.
   */
  decideFlag(user: PublicUser, id: string, keep: boolean): void {
    const live = this.started(id);
    const now = this.time.now();
    this.release(live, now);
    // An answer arriving after the time to decide ran out finds the game already over.
    this.settle(live, now);
    if (this.live.get(id) !== live) throw gameOver();
    const pending = live.data.flagPending;
    if (!pending) throw new UserError('CONFLICT', /*i18n*/ 'Nobody is out of time right now');
    if (!this.teamsOf(live, user.id).some((team) => pending.winners.includes(team))) {
      throw new UserError('FORBIDDEN', /*i18n*/ 'Only the other side can decide this');
    }
    if (!keep) {
      this.transition(live, this.flagApplied(live, pending.clocks, this.context(now, live)), now);
      return;
    }
    const { data } = live;
    let clocks = data.clocks;
    for (const key of pending.clocks) clocks = clocks && addTime(clocks, key, KEEP_PLAYING_MS);
    // Nothing moved while paused, so exactly the clocks that ran before tick again.
    clocks = clocks && advanceClocks(clocks, now, [], live.mode.runningClocks(data.state));
    this.update(live, { ...data, clocks, flagPending: null, rev: data.rev + 1, updatedAt: now });
  }

  /** "+30 s": adds GIFT_MS to the caller's opponent's clock, once per GIFT_COOLDOWN_MS per player. */
  giveTime(user: PublicUser, id: string): void {
    const live = this.started(id);
    const now = this.time.now();
    this.release(live, now);
    this.settle(live, now);
    if (this.live.get(id) !== live) throw gameOver();
    if (live.data.flagPending) throw new UserError('CONFLICT', /*i18n*/ 'The game is paused right now');
    const clock = this.giftClock(live, user.id);
    if (!clock) throw new UserError('BAD_REQUEST', /*i18n*/ "You can't give time right now");
    const last = live.giftAt.get(user.id);
    if (last !== undefined && now - last < GIFT_COOLDOWN_MS) {
      throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'One gift every 3 seconds');
    }
    live.giftAt.set(user.id, now);
    live.lastGift = { id: (live.lastGift?.id ?? 0) + 1, from: user, clock, at: now };
    const { data } = live;
    this.update(live, { ...data, clocks: data.clocks && addTime(data.clocks, clock, GIFT_MS), rev: data.rev + 1, updatedAt: now });
  }

  // ---------- watching ----------

  /** The Discord server a session is played in, or null. */
  guildOf(id: string): string | null {
    return (this.live.get(id)?.data ?? this.load(id))?.guildId ?? null;
  }

  /** Throws NOT_FOUND unless the session exists. */
  assertExists(id: string): void {
    if (!this.live.has(id) && !this.load(id)) throw notFound();
  }

  /** One open watch connection. Returns an idempotent disconnect. */
  connect(id: string, userId: string): () => void {
    let counts = this.watchers.get(id);
    if (!counts) {
      counts = new Map();
      this.watchers.set(id, counts);
    }
    const before = counts.get(userId) ?? 0;
    // Anything already due is judged on who was watching before this connection.
    if (before === 0) this.settleDue(id);
    counts.set(userId, before + 1);
    if (before === 0) this.presenceChanged(id, userId, true);

    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      const current = this.watchers.get(id);
      const n = (current?.get(userId) ?? 1) - 1;
      if (n > 0) {
        current?.set(userId, n);
        return;
      }
      this.settleDue(id);
      current?.delete(userId);
      if (current?.size === 0) this.watchers.delete(id);
      this.presenceChanged(id, userId, false);
    };
  }

  /** The session as `viewer` sees it (null: anonymous), seat labels in `locale`. */
  view(id: string, viewer: PublicUser | null, locale: Locale = DEFAULT_LOCALE): SessionView {
    const live = this.live.get(id);
    const data = live?.data ?? this.load(id);
    if (!data) throw notFound();
    const mode = live?.mode ?? this.modeOf(data.mode);
    const specs = live?.specs ?? mode.seats(data.config);
    const now = this.time.now();
    const actor = viewer ? this.actorOf(data, viewer.id) : null;
    const i18n = i18nFor(locale);
    const problem = data.status === 'waiting' ? this.startProblem(mode, data) : null;
    const seats: SeatView[] = specs.map(({ labelValues, ...spec }) => {
      const seat = data.seats.find((s) => s.seatId === spec.id);
      const user = seat?.user ?? null;
      return {
        ...spec,
        label: i18n._(spec.label, labelValues),
        user,
        ready: seat?.ready ?? false,
        connected: user ? this.isWatching(id, user.id) : false,
      };
    });
    const view = {
      id: data.id,
      mode: data.mode,
      status: data.status,
      rev: data.rev,
      roomId: data.roomId,
      hostId: data.hostId,
      config: data.config,
      seats,
      yourSeats: actor?.seatIds ?? [],
      clocks: data.clocks ? clockViews(data.clocks, now) : null,
      flagPending: data.flagPending
        ? { flagged: data.flagPending.clocks[0] ?? '', decidedBy: data.flagPending.winners, deadlineAt: data.flagPending.decideBy }
        : null,
      giveTimeTo: live && viewer ? this.giftClock(live, viewer.id) : null,
      timeGift: live?.lastGift ?? null,
      serverNow: now,
      game: data.status === 'waiting' ? null : mode.view(data.state, actor),
      result: data.result,
      rematch: data.rematch,
      gameIds: data.gameIds,
      previousSessionId: data.origin.kind === 'rematch' ? data.origin.previousId : null,
      tournamentId: data.origin.kind === 'tournament' ? data.origin.tournamentId : null,
      startProblem: problem ? i18n._(problem.text, problem.values) : null,
      seq: this.seqs.get(data.id) ?? this.lastSeq,
      createdAt: data.createdAt,
      startedAt: data.startedAt,
      endedAt: data.endedAt,
    };
    // The registry is keyed by mode id, so `config` and `game` match `mode`.
    return view as SessionView;
  }

  /** Whether the user has a seat they haven't left in a game being played right now. */
  playingNow(userId: string): boolean {
    for (const { data } of this.live.values()) {
      if (data.status !== 'active') continue;
      if (data.seats.some((s) => s.user?.id === userId && !data.abandoned.includes(s.seatId))) return true;
    }
    return false;
  }

  /** The game the user is playing right now (the newest one), for finding it again from anywhere and for friends. */
  playing(userId: string): { sessionId: string; mode: string } | null {
    let newest: SessionData | null = null;
    for (const { data } of this.live.values()) {
      if (data.status !== 'active' || (newest && newest.createdAt >= data.createdAt)) continue;
      if (data.seats.some((s) => s.user?.id === userId && !data.abandoned.includes(s.seatId))) newest = data;
    }
    return newest && { sessionId: newest.id, mode: newest.mode };
  }

  /** Mode and status of every live session, for metrics. */
  liveSessions(): { mode: string; status: SessionStatus }[] {
    return [...this.live.values()].map(({ data }) => ({ mode: data.mode, status: data.status }));
  }

  /** False while the server drains for a deploy. */
  acceptingGames(): boolean {
    return this.deploy.draining === null;
  }

  /** Throws the friendly drain refusal while the server drains for a deploy. */
  assertAcceptingGames(): void {
    this.deploy.assertAccepting();
  }

  /** Waiting and active sessions in a room, oldest first. */
  summaries(roomId: string): SessionSummary[] {
    const list: SessionSummary[] = [];
    for (const { data, specs } of this.live.values()) {
      if (data.roomId !== roomId) continue;
      const summary = {
        id: data.id,
        mode: data.mode,
        config: data.config,
        status: data.status,
        hostId: data.hostId,
        seats: specs.map((spec) => ({
          id: spec.id,
          team: spec.team,
          // Room-wide, so English; the web shows seat labels from per-viewer views.
          label: i18nFor(DEFAULT_LOCALE)._(spec.label, spec.labelValues),
          user: data.seats.find((s) => s.seatId === spec.id)?.user ?? null,
        })),
        challengeId: data.origin.kind === 'challenge' ? data.origin.challengeId : null,
        createdAt: data.createdAt,
        startedAt: data.startedAt,
      };
      list.push(summary as SessionSummary);
    }
    return list.sort((a, b) => a.createdAt - b.createdAt);
  }

  /**
   * Games being played in a room with their projection sequence, oldest first: the mini board feed re-projects
   * (`view(id, null)`) only the ones whose `seq` moved since it last looked.
   */
  activeIn(roomId: string): { id: string; seq: number; createdAt: number }[] {
    const list: { id: string; seq: number; createdAt: number }[] = [];
    for (const { data } of this.live.values()) {
      if (data.roomId === roomId && data.status === 'active')
        list.push({ id: data.id, seq: this.seqs.get(data.id) ?? this.lastSeq, createdAt: data.createdAt });
    }
    return list.sort((a, b) => a.createdAt - b.createdAt);
  }

  // ---------- internals: lifecycle ----------

  private blank(
    mode: string,
    config: unknown,
    roomId: string | null,
    guildId: string | null,
    origin: SessionOrigin,
    now: number,
  ): SessionData {
    return {
      id: newId(),
      mode,
      status: 'waiting',
      roomId,
      guildId,
      hostId: null,
      origin,
      config,
      seats: [],
      state: null,
      clocks: null,
      rev: 0,
      abandoned: [],
      result: null,
      rematch: { requestedBy: [], left: [], nextSessionId: null },
      gameIds: [],
      flagPending: null,
      createdAt: now,
      startedAt: null,
      endedAt: null,
      updatedAt: now,
    };
  }

  private startWith(
    modeId: string,
    mode: AnyMode,
    config: unknown,
    users: (PublicUser | null)[],
    roomId: string | null,
    guildId: string | null,
    origin: SessionOrigin,
  ): string {
    const now = this.time.now();
    this.assertCanPlay(
      users.flatMap((u) => (u ? [u] : [])),
      origin,
    );
    const specs = mode.seats(config);
    const data: SessionData = {
      ...this.blank(modeId, config, roomId, guildId, origin, now),
      seats: specs.map((s, i) => ({ seatId: s.id, user: users[i] ?? null, ready: true })),
    };
    this.activate(
      { data, mode, specs, awaySince: new Map(), timer: null, task: null, giftAt: new Map(), lastGift: null, hold: null },
      data.seats,
      now,
    );
    return data.id;
  }

  /** Turns a session with its seats filled into a running game. */
  private activate(live: LiveSession, seated: SeatAssignment[], now: number): void {
    const { mode, data } = live;
    const seats = mode.fillSeats?.(data.config, seated) ?? seated;
    const occupied = seats.filter((s) => s.user).map((s) => s.seatId);
    const state = mode.init(data.config, occupied, this.context(now, live));
    const controls = mode.clocks(data.config);
    const clocks = controls ? advanceClocks(initClocks(controls), now, [], mode.runningClocks(state)) : null;
    const next: SessionData = { ...data, status: 'active', seats, state, clocks, rev: data.rev + 1, startedAt: now, updatedAt: now };
    this.persist(next);
    live.data = next;
    for (const s of seats) if (s.user && !this.isWatching(next.id, s.user.id)) live.awaySince.set(s.user.id, now);
    this.live.set(next.id, live);
    this.schedule(live);
    this.publish(next);
    // Someone who just started playing can't also wait at a table: its start would pull them out of this game.
    const userIds = seats.flatMap((s) => (s.user ? [s.user.id] : []));
    for (const userId of userIds) this.standEverywhere(userId);
    this.events.emit('session.started', { sessionId: next.id, roomId: next.roomId, userIds });
  }

  /** Applies a mode transition: clocks, revision, persistence, then either reschedule or finish. */
  private transition(live: LiveSession, applied: Applied<unknown>, now: number, abandonedSeat?: string): void {
    const { mode, data } = live;
    const result = mode.result(applied.state);
    // A paused game stays paused until the winners answer.
    const running = result || data.flagPending ? [] : mode.runningClocks(applied.state);
    const next: SessionData = {
      ...data,
      state: result ? applied.state : this.storeEndedBoards(live, applied.state, now),
      clocks: data.clocks && advanceClocks(data.clocks, now, applied.turnEndedFor ?? [], running),
      rev: data.rev + 1,
      abandoned: abandonedSeat ? [...data.abandoned, abandonedSeat] : data.abandoned,
      flagPending: result ? null : data.flagPending,
      updatedAt: now,
    };
    if (result) {
      this.finish(live, next, result, now);
      return;
    }
    this.update(live, next);
    const gone = abandonedSeat && next.seats.find((s) => s.seatId === abandonedSeat)?.user;
    if (gone) this.events.emit('session.left', { userId: gone.id });
  }

  /**
   * Stores the boards that ended while the session goes on (Mode.boardGames) and returns the state
   * noting their game ids, before that state is persisted. A board ended before a restart by a server
   * that didn't store it has no id noted yet, so it is stored at the next change.
   */
  private storeEndedBoards(live: LiveSession, state: unknown, now: number): unknown {
    const { mode, data } = live;
    if (!mode.boardGames) return state;
    const pending = mode.boardGames.pending(state, {
      sessionId: data.id,
      config: data.config,
      seats: data.seats,
      guildId: data.guildId,
      startedAt: data.startedAt ?? now,
      endedAt: now,
    });
    if (pending.length === 0) return state;
    return mode.boardGames.stored(state, new Map(pending.map((r) => [r.sessionBoard ?? 0, this.games.record(r).id])));
  }

  /** Stores a change to a session that goes on, then reschedules and tells everyone. */
  private update(live: LiveSession, next: SessionData): void {
    this.persist(next);
    live.data = next;
    this.schedule(live);
    // Moves, clocks and offers change nothing the room lists: only the game's watchers and the mini boards hear.
    this.publish(next, false);
  }

  /** A flag the winners may forgive: every clock stops until they answer or FLAG_DECIDE_MS runs out. */
  private pause(live: LiveSession, pending: FlagPending, now: number): void {
    const { data } = live;
    const clocks = data.clocks && advanceClocks(data.clocks, now, [], []);
    this.update(live, { ...data, clocks, flagPending: pending, rev: data.rev + 1, updatedAt: now });
  }

  /** A live session that has started; one that is over or still waiting is refused. */
  private started(id: string): LiveSession {
    const live = this.live.get(id);
    if (!live) throw this.load(id) ? gameOver() : notFound();
    if (live.data.status === 'waiting') throw new UserError('CONFLICT', /*i18n*/ "The game hasn't started yet");
    return live;
  }

  private finish(live: LiveSession, data: SessionData, result: SessionResult, now: number): void {
    const startedAt = data.startedAt ?? now;
    const records =
      result.kind === 'aborted'
        ? undefined
        : live.mode.records?.(data.state, {
            sessionId: data.id,
            config: data.config,
            seats: data.seats,
            result,
            guildId: data.guildId,
            startedAt,
            endedAt: now,
          });
    // Boards stored as they ended come back with the id they got then.
    const stored = (records ?? []).map((r) => [r.sessionBoard ?? 0, this.games.record(r).id] as const);
    const gameIds = stored.map(([, id]) => id);
    const ended: SessionData = {
      ...data,
      state: live.mode.boardGames && stored.length > 0 ? live.mode.boardGames.stored(data.state, new Map(stored)) : data.state,
      status: result.kind === 'aborted' ? 'aborted' : 'finished',
      result,
      gameIds,
      flagPending: null,
      endedAt: now,
    };
    this.persist(ended);
    this.clearTimer(live);
    live.task?.controller.abort();
    live.task = null;
    this.live.delete(data.id);
    this.publish(ended);
    this.events.emit('session.finished', {
      sessionId: ended.id,
      mode: ended.mode,
      config: ended.config,
      roomId: ended.roomId,
      guildId: ended.guildId,
      origin: ended.origin,
      seats: live.specs.map((spec) => ({
        seatId: spec.id,
        team: spec.team,
        user: ended.seats.find((s) => s.seatId === spec.id)?.user ?? null,
      })),
      result,
      gameIds,
      endedAt: now,
    });
  }

  /** Ends a live session with a result the mode didn't produce itself (adjudication, idle). */
  private endWith(live: LiveSession, result: SessionResult, now: number): void {
    const { mode, data } = live;
    const state = mode.onAdjudicate ? mode.onAdjudicate(data.state, result, this.context(now, live)) : data.state;
    const clocks = data.clocks && advanceClocks(data.clocks, now, [], []);
    this.finish(live, { ...data, state, clocks, rev: data.rev + 1, updatedAt: now }, result, now);
  }

  /**
   * Refuses a new game while draining, or for anyone already in MAX_ACTIVE_SESSIONS games. Tournament
   * games always start: they belong to an event that is already running.
   */
  private assertCanPlay(users: PublicUser[], origin: SessionOrigin): void {
    if (origin.kind === 'tournament') return;
    this.deploy.assertAccepting();
    for (const user of users) {
      let playing = 0;
      for (const { data } of this.live.values()) {
        if (data.status === 'active' && data.seats.some((s) => s.user?.id === user.id)) playing++;
      }
      if (playing >= MAX_ACTIVE_SESSIONS) {
        throw new UserError('CONFLICT', /*i18n*/ '{name} is already in {max} games. Finish one first.', {
          name: user.name,
          max: MAX_ACTIVE_SESSIONS,
        });
      }
    }
  }

  /** Runs whatever is already due on a live session, before its watchers change. */
  private settleDue(id: string): void {
    const live = this.live.get(id);
    if (live?.data.status !== 'active') return;
    this.settle(live, this.time.now());
    if (this.live.get(id) === live) this.schedule(live);
  }

  /**
   * Saves running clocks as of `now` without a visible change (no rev, no notification), so a
   * restart charges thinking time up to here and refunds only the downtime after it.
   */
  private checkpoint(live: LiveSession, now: number): void {
    const { data } = live;
    const clocks = data.clocks && advanceClocks(data.clocks, now, [], Object.keys(data.clocks.running));
    const next: SessionData = { ...data, clocks, updatedAt: now };
    this.persist(next);
    live.data = next;
  }

  /**
   * Writes the heartbeat now and every HEARTBEAT_MS: one row with the time and the games frozen
   * after a restart, never a write per game (see resume).
   */
  private beat(): void {
    const row = {
      id: 1,
      at: this.time.now(),
      frozen: [...this.live.values()].filter((l) => l.hold).map((l) => l.data.id),
    };
    this.db.insert(sessionHeartbeat).values(row).onConflictDoUpdate({ target: sessionHeartbeat.id, set: row }).run();
    this.heartbeatTimer = this.time.setTimeout(() => this.beat(), HEARTBEAT_MS);
  }

  private startRematch(data: SessionData): string {
    const mode = this.modeOf(data.mode);
    const specs = mode.seats(data.config);
    const users = new Map(data.seats.flatMap((s) => (s.user ? [[s.user.id, s.user] as const] : [])));
    const previous = specs.map((spec) => data.seats.find((s) => s.seatId === spec.id)?.user?.id ?? null);
    // Default rotation: everyone moves one seat along (a 1v1 swaps colors).
    const next = mode.rematchSeats?.(data.config, previous) ?? previous.map((_, i) => previous[(i + 1) % previous.length] ?? null);
    const seated = next.map((userId) => (userId ? (users.get(userId) ?? null) : null));
    return this.startWith(data.mode, mode, data.config, seated, data.roomId, data.guildId, { kind: 'rematch', previousId: data.id });
  }

  private updateEnded(data: SessionData, rematch: RematchState): void {
    const next: SessionData = { ...data, rematch, rev: data.rev + 1, updatedAt: this.time.now() };
    this.persist(next);
    this.notifyWatchers(next.id);
  }

  // ---------- internals: tables ----------

  private waiting(id: string): LiveSession {
    const live = this.live.get(id);
    if (!live) throw this.load(id) ? gameOver() : notFound();
    if (live.data.status !== 'waiting') throw new UserError('CONFLICT', /*i18n*/ 'The game already started');
    return live;
  }

  private assertNotAtTable(userId: string): void {
    for (const { data } of this.live.values()) {
      if (data.status === 'waiting' && data.seats.some((s) => s.user?.id === userId)) {
        throw new UserError('CONFLICT', /*i18n*/ "You're already at a table. Stand up there first.");
      }
    }
  }

  private assertNotPlaying(userId: string): void {
    if (this.playingNow(userId)) throw new UserError('CONFLICT', /*i18n*/ 'Finish your game first.');
  }

  /** Tables live in memory only, so a change is just swap and publish. */
  private updateTable(live: LiveSession, patch: Partial<Pick<SessionData, 'seats' | 'hostId'>>): void {
    live.data = { ...live.data, ...patch, rev: live.data.rev + 1, updatedAt: this.time.now() };
    this.publish(live.data);
  }

  /** Frees the user's seat; the host role moves on, and an empty table closes. */
  private vacate(live: LiveSession, userId: string): void {
    const seats = live.data.seats.map((s) => (s.user?.id === userId ? { seatId: s.seatId, user: null, ready: false } : s));
    let hostId = live.data.hostId;
    if (hostId === userId) hostId = seats.find((s) => s.user)?.user?.id ?? null;
    if (!hostId) {
      this.discard(live);
      return;
    }
    this.updateTable(live, { seats: seats.map((s) => (s.user?.id === hostId ? { ...s, ready: true } : s)), hostId });
  }

  private discard(live: LiveSession): void {
    this.live.delete(live.data.id);
    this.notifyWatchers(live.data.id);
    if (live.data.roomId) this.rooms.changed(live.data.roomId);
  }

  private closeTablesIn(roomId: string): void {
    for (const live of [...this.live.values()]) {
      if (live.data.status === 'waiting' && live.data.roomId === roomId) this.discard(live);
    }
  }

  private standEverywhere(userId: string): void {
    for (const live of [...this.live.values()]) {
      if (live.data.status === 'waiting' && live.data.seats.some((s) => s.user?.id === userId)) this.vacate(live, userId);
    }
  }

  // ---------- internals: timers, presence ----------

  /** Everything time-based that could end or change the session next: flags, mode deadlines, abandonment. */
  private nextEvent(live: LiveSession): DueEvent | null {
    const { data, mode } = live;
    // Frozen after a restart: nothing is due until the hold ends (see settle).
    if (live.hold) return null;
    let next: DueEvent | null = null;
    const consider = (event: DueEvent) => {
      if (!next || event.at < next.at) next = event;
    };
    // Paused for a flag: only the winners' answer (or their time running out) moves the game on.
    const pending = data.flagPending;
    if (pending) return { at: pending.decideBy, run: (l, ctx) => ({ applied: this.flagApplied(l, pending.clocks, ctx) }) };
    const flag = data.clocks ? nextFlag(data.clocks) : null;
    if (flag) {
      consider({
        at: flag.at,
        run: (l, ctx) => {
          const applied = this.flagApplied(l, flag.keys, ctx);
          const pause = this.flagPendingFor(l, flag.keys, applied, ctx.now);
          return pause ? { pause } : { applied };
        },
      });
    }
    const deadline = mode.deadline?.(data.state) ?? null;
    const onDeadline = mode.onDeadline;
    if (deadline !== null && onDeadline) consider({ at: deadline, run: (l, ctx) => ({ applied: onDeadline(l.data.state, ctx) }) });
    for (const spec of live.specs) {
      const userId = data.seats.find((s) => s.seatId === spec.id)?.user?.id;
      const since = userId ? live.awaySince.get(userId) : undefined;
      if (!userId || since === undefined || data.abandoned.includes(spec.id)) continue;
      if (!this.opponentWatching(live, userId, spec.team)) continue;
      consider({
        at: since + ABANDON_MS,
        run: (l, ctx) => ({ applied: l.mode.onAbandon(l.data.state, spec.id, ctx), abandonedSeat: spec.id }),
      });
    }
    // Everyone in the game is away: end it after a while instead of playing on for nobody.
    let lastLeft: number | null = null;
    for (const seat of data.seats) {
      if (!seat.user) continue;
      const since = live.awaySince.get(seat.user.id);
      if (since === undefined) {
        lastLeft = null;
        break;
      }
      lastLeft = Math.max(lastLeft ?? since, since);
    }
    if (lastLeft !== null) {
      consider({
        at: lastLeft + IDLE_MS,
        run: (l, ctx) => (l.mode.onIdle ? { applied: l.mode.onIdle(l.data.state, ctx) } : { endWith: IDLE_RESULT }),
      });
    }
    return next;
  }

  /** Runs every time-based event due by `now`, earliest first. */
  private settle(live: LiveSession, now: number): void {
    if (live.hold && now >= live.hold.until) this.release(live, now);
    for (;;) {
      if (this.live.get(live.data.id) !== live) return;
      const event = this.nextEvent(live);
      if (!event || event.at > now) return;
      const outcome = event.run(live, this.context(now, live));
      if ('endWith' in outcome) this.endWith(live, outcome.endWith, now);
      else if ('pause' in outcome) this.pause(live, outcome.pause, now);
      else this.transition(live, outcome.applied, now, outcome.abandonedSeat);
    }
  }

  /** Arms the timer for the next due event and keeps the mode's task current. Runs after every change. */
  private schedule(live: LiveSession): void {
    this.clearTimer(live);
    const id = live.data.id;
    // Frozen: no mode task (a bot would move) and no due events, just the end of the hold.
    if (live.hold) {
      live.timer = this.time.setTimeout(() => this.onTimer(id), Math.max(0, live.hold.until - this.time.now()));
      return;
    }
    this.syncTask(live);
    const event = this.nextEvent(live);
    if (!event) return;
    live.timer = this.time.setTimeout(() => this.onTimer(id), Math.max(0, event.at - this.time.now()));
  }

  /** Starts the mode's task when its key changed, aborting the stale one. */
  private syncTask(live: LiveSession): void {
    const task = live.mode.task?.(live.data.state) ?? null;
    if (live.task?.key === task?.key) return;
    live.task?.controller.abort();
    live.task = null;
    if (!task) return;
    const current = { key: task.key, controller: new AbortController() };
    live.task = current;
    const { signal } = current.controller;
    task.run({ signal, engine: this.engine, sessionId: live.data.id }).then(
      (command) => this.taskDone(live, current, command),
      (err: unknown) => {
        if (signal.aborted) return;
        console.error(`Session ${live.data.id}: task ${current.key} failed`, err);
        captureError(err, { job: 'session-task', mode: live.data.mode });
      },
    );
  }

  /** Applies a finished task's command, unless the game moved on while it ran. */
  private taskDone(live: LiveSession, current: NonNullable<LiveSession['task']>, command: unknown): void {
    if (current.controller.signal.aborted) return;
    const id = live.data.id;
    const now = this.time.now();
    // A flag or deadline that fell due while the task ran comes first and may make it stale.
    this.settle(live, now);
    if (this.live.get(id) !== live || live.task !== current) return;
    let applied: Applied<unknown>;
    try {
      applied = live.mode.apply(live.data.state, SYSTEM_ACTOR, command, this.context(now, live));
    } catch (err) {
      // The key stays marked as done, so a buggy task can't loop.
      console.error(`Session ${id}: the mode refused its own task ${current.key}`, err);
      captureError(err, { job: 'session-task', mode: live.data.mode });
      return;
    }
    this.transition(live, applied, now);
  }

  private onTimer(id: string): void {
    const live = this.live.get(id);
    if (!live) return;
    live.timer = null;
    try {
      this.settle(live, this.time.now());
      if (this.live.get(id) === live) this.schedule(live);
    } catch (err) {
      // Tagged here, then thrown on as before: the process-level handler skips an error already reported.
      captureError(err, { job: 'session-clock', mode: live.data.mode });
      throw err;
    }
  }

  private clearTimer(live: LiveSession): void {
    if (live.timer === null) return;
    this.time.clearTimeout(live.timer);
    live.timer = null;
  }

  /**
   * Ends the post-restart hold: clocks that ran before tick again from `now`, and mode timers and a
   * pending flag move by the time it lasted. Not a game change (no new revision, like a checkpoint),
   * so a move sent with the revision from before the restart still counts.
   */
  private release(live: LiveSession, now: number): void {
    const hold = live.hold;
    if (!hold) return;
    live.hold = null;
    const pausedMs = Math.max(0, now - hold.since);
    const { data, mode } = live;
    const state = mode.onResume ? mode.onResume(data.state, pausedMs) : data.state;
    const running = data.flagPending ? [] : mode.runningClocks(state);
    this.update(live, {
      ...data,
      state,
      clocks: data.clocks && advanceClocks(data.clocks, now, [], running),
      flagPending: data.flagPending && { ...data.flagPending, decideBy: data.flagPending.decideBy + pausedMs },
      updatedAt: now,
    });
  }

  /** Whether every player still in the game has it open. */
  private everyoneBack(live: LiveSession): boolean {
    const { data } = live;
    return data.seats.every((s) => !s.user || data.abandoned.includes(s.seatId) || this.isWatching(data.id, s.user.id));
  }

  private presenceChanged(id: string, userId: string, watching: boolean): void {
    const live = this.live.get(id);
    if (live?.data.status === 'active' && live.data.seats.some((s) => s.user?.id === userId)) {
      const now = this.time.now();
      if (watching) live.awaySince.delete(userId);
      else live.awaySince.set(userId, now);
      if (watching && live.hold && this.everyoneBack(live)) this.release(live, now);
      // Someone coming back can make an opponent's long absence count right away.
      this.settle(live, now);
      if (this.live.get(id) === live && live.mode.onPresence) {
        const applied = live.mode.onPresence(live.data.state, this.context(now, live));
        if (applied) this.transition(live, applied, now);
      }
      if (this.live.get(id) === live) this.schedule(live);
    }
    this.notifyWatchers(id);
  }

  private isWatching(id: string, userId: string): boolean {
    return (this.watchers.get(id)?.get(userId) ?? 0) > 0;
  }

  private opponentWatching(live: LiveSession, userId: string, team: string): boolean {
    return live.specs.some((spec) => {
      const other = live.data.seats.find((s) => s.seatId === spec.id)?.user?.id;
      return spec.team !== team && other !== undefined && other !== userId && this.isWatching(live.data.id, other);
    });
  }

  // ---------- internals: storage ----------

  /**
   * Tells the session's watchers and the room's mini boards. `listed`: something the room's lobby shows
   * changed too (the game started or ended, a seat or the host at a table), so the room hears as well.
   */
  private publish(data: SessionData, listed = true): void {
    this.notifyWatchers(data.id);
    if (!data.roomId) return;
    this.events.notify(roomGamesTopic(data.roomId));
    if (listed) this.rooms.changed(data.roomId);
  }

  /** Tells watchers the session changed, with a newer projection sequence. */
  private notifyWatchers(id: string): void {
    this.seqs.set(id, ++this.lastSeq);
    this.events.notify(sessionTopic(id));
  }

  private persist(data: SessionData): void {
    const row = {
      ...data,
      startedAt: data.startedAt ?? data.createdAt,
    };
    this.db.insert(gameSessions).values(row).onConflictDoUpdate({ target: gameSessions.id, set: row }).run();
  }

  private load(id: string): SessionData | null {
    const row = this.db.select().from(gameSessions).where(eq(gameSessions.id, id)).get();
    return row ? { ...row } : null;
  }

  /**
   * Picks active sessions back up after a restart. The downtime isn't charged to anyone, and each
   * game stays frozen until its players are back (RECONNECT_GRACE_MS at most).
   *
   * The server was last alive at its last write: a game's own row (a clean shutdown saves each one)
   * or the heartbeat, whichever is later. After a crash that's the heartbeat, so a running clock is
   * charged up to it and refunded from there. A game that was still frozen at that beat was not
   * played since its row, so its row's time counts.
   */
  private resume(): void {
    const now = this.time.now();
    const beat = this.db.select().from(sessionHeartbeat).where(eq(sessionHeartbeat.id, 1)).get();
    for (const row of this.db.select().from(gameSessions).where(eq(gameSessions.status, 'active')).all()) {
      const mode = this.modes[row.mode];
      if (!mode) {
        console.error(`Session ${row.id} uses unknown mode ${row.mode}; leaving it stored`);
        continue;
      }
      const lastAlive = beat && !beat.frozen.includes(row.id) ? Math.max(row.updatedAt, beat.at) : row.updatedAt;
      const pausedMs = Math.max(0, now - lastAlive);
      const clocks = row.clocks && shiftClocks(row.clocks, pausedMs);
      const resumed: SessionData = {
        ...row,
        state: mode.onResume ? mode.onResume(row.state, pausedMs) : row.state,
        clocks,
        flagPending: row.flagPending && { ...row.flagPending, decideBy: row.flagPending.decideBy + pausedMs },
        updatedAt: now,
      };
      // Saved as of now, once per start: if this process dies while the game is still frozen, the
      // next start refunds from here (the heartbeat lists it as frozen).
      this.persist(resumed);
      // Stopped as of now; release() starts the ones the game runs.
      const data: SessionData = { ...resumed, clocks: clocks && advanceClocks(clocks, now, [], []) };
      const live: LiveSession = {
        data,
        mode,
        specs: mode.seats(data.config),
        awaySince: new Map(),
        timer: null,
        task: null,
        giftAt: new Map(),
        lastGift: null,
        hold: { since: now, until: now + RECONNECT_GRACE_MS },
      };
      for (const s of data.seats) if (s.user) live.awaySince.set(s.user.id, now);
      this.live.set(data.id, live);
      this.schedule(live);
    }
  }

  // ---------- internals: helpers ----------

  private modeOf(id: string): AnyMode {
    const mode = this.modes[id];
    if (!mode) throw new UserError('INTERNAL_SERVER_ERROR', /*i18n*/ 'This game uses a mode that no longer exists');
    return mode;
  }

  private context(now: number, live?: LiveSession): ModeContext {
    if (!live) return { now, random: this.random };
    const id = live.data.id;
    const connectedSeats = live.data.seats.filter((s) => s.user && this.isWatching(id, s.user.id)).map((s) => s.seatId);
    return { now, random: this.random, connectedSeats, tournament: live.data.origin.kind === 'tournament' };
  }

  private actorOf(data: SessionData, userId: string): Actor {
    return { userId, seatIds: data.seats.filter((s) => s.user?.id === userId).map((s) => s.seatId) };
  }

  /** Teams the user plays for in this session. */
  private teamsOf(live: LiveSession, userId: string): string[] {
    const seatIds = this.actorOf(live.data, userId).seatIds;
    return live.specs.filter((spec) => seatIds.includes(spec.id)).map((spec) => spec.team);
  }

  /** What the mode says these flags mean. */
  private flagApplied(live: LiveSession, clocks: string[], ctx: ModeContext): Applied<unknown> {
    const { mode, data } = live;
    return clocks.length > 1 && mode.onSimultaneousFlags
      ? mode.onSimultaneousFlags(data.state, clocks, ctx)
      : mode.onFlag(data.state, clocks[0]!, ctx);
  }

  /**
   * The pause a flag calls for, or null when it simply ends the game as `applied` says: modes
   * without `keepPlaying`, tournament games, and flags without a winner (the other side can't
   * mate, both teams out at once).
   */
  private flagPendingFor(live: LiveSession, clocks: string[], applied: Applied<unknown>, now: number): FlagPending | null {
    if (!live.mode.keepPlaying || live.data.origin.kind === 'tournament') return null;
    const result = live.mode.result(applied.state);
    if (result?.kind !== 'win') return null;
    return { clocks, winners: result.winners, decideBy: now + FLAG_DECIDE_MS };
  }

  /** The clock `userId` may give time to right now, or null. */
  private giftClock(live: LiveSession, userId: string): string | null {
    const { data, mode } = live;
    const keepPlaying = mode.keepPlaying;
    if (!keepPlaying || !data.clocks || data.status !== 'active' || data.flagPending || data.origin.kind === 'tournament') return null;
    for (const seat of this.actorOf(data, userId).seatIds) {
      const clock = keepPlaying.opponentClock(seat, data.state);
      if (clock !== null && clock in data.clocks.remaining) return clock;
    }
    return null;
  }

  /** Distinct users who sat in the session. */
  private playersOf(data: SessionData): string[] {
    return [...new Set(data.seats.flatMap((s) => (s.user ? [s.user.id] : [])))];
  }
}
