import { setTimeout as sleep } from 'node:timers/promises';
import type { HubView, PublicUser, RoomRef, RoomSnapshot, SessionView } from '@rok/shared';
import { z } from 'zod';
import type { ChessEngine } from '../engine/engine';
import { modes as defaultModes } from '../modes';
import { ChaosQueueService } from '../modules/chaos/service';
import { FriendsService } from '../modules/friends/service';
import { HubService } from '../modules/hub/service';
import { LobbyService } from '../modules/lobby/service';
import { OpponentAlerts } from '../modules/matchmaking/alerts';
import { MatchmakingService } from '../modules/matchmaking/service';
import { LadderService } from '../modules/rating/ladder';
import { ReactionService } from '../modules/reactions/service';
import { RoomBoardsService } from '../modules/rooms/service';
import { SafetyService } from '../modules/safety/service';
import { ArenaResultsService } from '../modules/tournaments/arenaResults';
import { OpenArenaService } from '../modules/tournaments/openArena';
import { TournamentService } from '../modules/tournaments/service';
import { DeployState } from '../platform/deploy';
import { EventBus } from '../platform/events';
import { PresenceService } from '../platform/presence';
import { RoomService } from '../platform/rooms';
import type { Services } from '../services';
import { createTestContext, feed, type TestApi } from '../testing';
import { createCallerFactory } from '../trpc/init';
import { appRouter } from '../trpc/router';
import { SessionService } from './service';
import type { TimeSource } from './time';
import { CommandRejected, type Mode, type ModeRegistry } from './types';

/** Manual time: `advance()` moves the clock and fires due timers in order. */
export class FakeTime implements TimeSource {
  t = 1_700_000_000_000;
  private nextId = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();

  now = (): number => this.t;

  setTimeout = (fn: () => void, ms: number): number => {
    const id = this.nextId++;
    this.timers.set(id, { at: this.t + ms, fn });
    return id;
  };

  clearTimeout = (handle: unknown): void => {
    if (typeof handle === 'number') this.timers.delete(handle);
  };

  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      let next: [number, { at: number; fn: () => void }] | undefined;
      for (const entry of this.timers) if (entry[1].at <= end && (!next || entry[1].at < next[1].at)) next = entry;
      if (!next) break;
      this.timers.delete(next[0]);
      this.t = Math.max(this.t, next[1].at);
      next[1].fn();
    }
    this.t = end;
  }

  /** Drops every pending timer, like the process dying. */
  clearAll(): void {
    this.timers.clear();
  }
}

const createCaller = createCallerFactory(appRouter);

export const ROOM: RoomRef = { kind: 'web', code: 'room1' };

/** Lets pending promise callbacks and zero-delay real timers (room grace 0) run. */
export const tick = () => sleep(5);

export interface LiveTestOptions {
  modes?: ModeRegistry;
  random?: () => number;
  /** Default: a FakeEngine that plays the first legal move. */
  engine?: ChessEngine;
}

/**
 * Like createTestContext, but sessions and lobby run on fake time with deterministic randomness,
 * and `restart()` rebuilds the in-memory services on the same database like a server restart.
 */
export async function createLiveTestContext(options: LiveTestOptions = {}) {
  const base = await createTestContext({ engine: options.engine });
  // Replaced below by ones on fake time; the base ones would run on real time (a heartbeat, the daily arena) into the same database.
  base.services.sessions.stop();
  base.services.openArena.stop();
  base.services.tournaments.stop();
  base.services.arenaResults.stop();
  base.services.opponentAlerts.stop();
  const time = new FakeTime();

  const build = (): Services => {
    const events = new EventBus();
    const deploy = new DeployState({ events, time, version: 'test' });
    const rooms = new RoomService(base.discord, events, deploy, 0, () => 0);
    const { db, games, users, engine } = base.services;
    const random = options.random ?? (() => 0);
    const safety = new SafetyService({ db, events, users, games, time, maintainers: base.services.env.MAINTAINER_IDS });
    const modes = options.modes ?? defaultModes;
    const sessions = new SessionService({ db, events, rooms, games, modes, time, random, engine, deploy, guard: safety });
    const presence = new PresenceService({ events, time });
    const ladder = new LadderService({ db, events, games, users, rooms, safety });
    const tournaments = new TournamentService({ db, events, rooms, sessions, presence, safety, time, random });
    const matchmaking = new MatchmakingService({ db, events, presence, sessions, ladder, safety, time, random });
    const friends = new FriendsService({ events, presence, sessions, safety, users, games, time });
    const { discord } = base;
    const membersOf = (guildId: string, ids: readonly string[]) => base.services.daily.boards.membersAmong(guildId, ids);
    return {
      ...base.services,
      events,
      deploy,
      rooms,
      sessions,
      presence,
      safety,
      ladder,
      matchmaking,
      friends,
      hub: new HubService({ events, presence, sessions, matchmaking, friends, safety, tournaments, time }),
      lobby: new LobbyService({ rooms, events, sessions, safety, time }),
      tournaments,
      openArena: new OpenArenaService({ db, discord, tournaments, time, siteUrl: null }),
      arenaResults: new ArenaResultsService({ db, events, discord, tournaments, users, safety, time, membersOf, siteUrl: null }),
      opponentAlerts: new OpponentAlerts({ db, events, discord, sessions, ladder, safety, matchmaking, time, siteUrl: null }),
      roomBoards: new RoomBoardsService({ events, rooms, sessions, time }),
      chaosQueue: new ChaosQueueService({ rooms, events, sessions, time }),
      reactions: new ReactionService({
        events,
        time,
        seating: (id, user) => {
          const view = sessions.view(id, user);
          const players = new Set(view.seats.flatMap((seat) => (seat.user ? [seat.user.id] : []))).size;
          return { seatId: view.yourSeats[0] ?? null, players, roomId: view.roomId };
        },
        inRoom: (roomId, userId) => rooms.isMember(roomId, userId),
        ownsPack: (userId, pack) => base.services.cosmetics.owns(userId, pack),
      }),
    };
  };

  let services = build();
  const open = new Set<() => Promise<void>>();

  /** Every connection drops, then the in-memory services go away. */
  const shutdown = async () => {
    for (const close of [...open]) await close();
    services.sessions.stop();
    services.deploy.stop();
    services.openArena.stop();
    services.arenaResults.stop();
    services.opponentAlerts.stop();
    services.matchmaking.stop();
    services.friends.stop();
    services.hub.stop();
    services.presence.stop();
    services.safety.stop();
    services.lobby.stop();
    services.tournaments.stop();
    services.roomBoards.stop();
    services.chaosQueue.stop();
  };

  const ctx = {
    time,
    base,
    get services() {
      return services;
    },
    signIn(id: string, name = `user${id}`) {
      const user = base.signIn(id, name).user;
      return new Player(user, () => services, open);
    },
    /**
     * A clean restart (graceful shutdown, `downtimeMs` down, fresh start on the same database), or
     * with `crash` the process just dies: no shutdown work, timers gone, connections dropped.
     */
    async restart(downtimeMs = 0, { crash = false }: { crash?: boolean } = {}): Promise<void> {
      if (crash) {
        time.clearAll();
        open.clear();
      } else {
        await shutdown();
      }
      time.advance(downtimeMs);
      services = build();
    },
    async close(): Promise<void> {
      await shutdown();
      base.close();
    },
  };
  return ctx;
}

export type LiveTestContext = Awaited<ReturnType<typeof createLiveTestContext>>;

/** A signed-in user with tRPC callers on the current services. */
export class Player {
  readonly user: PublicUser;
  private readonly services: () => Services;
  private readonly open: Set<() => Promise<void>>;

  constructor(user: PublicUser, services: () => Services, open: Set<() => Promise<void>>) {
    this.user = user;
    this.services = services;
    this.open = open;
  }

  get id(): string {
    return this.user.id;
  }

  get api() {
    return createCaller({ user: this.user, services: this.services() });
  }

  /** Joins the room and returns its snapshot feed. */
  async join(room: RoomRef = ROOM) {
    const { iterable, close } = await this.subscribe((api) => api.rooms.watch({ room }));
    const snapshots = feed<RoomSnapshot>(iterable);
    await snapshots.next();
    return { snapshots, leave: close };
  }

  /** Opens Rok's hub (being online anywhere) and returns its feed (first view already pulled). */
  async online() {
    const { iterable, close } = await this.subscribe((api) => api.hub.watch());
    const views = feed<HubView>(iterable);
    await views.next();
    return { views, leave: close };
  }

  /** Opens the session and returns its view feed (first view already pulled). */
  async watch(id: string) {
    const { iterable, close } = await this.subscribe((api) => api.sessions.watch({ id }));
    const views = feed<SessionView>(iterable);
    const first = await views.next();
    return { views, first, close };
  }

  /**
   * A subscription that `close()` ends like a client disconnecting: the signal aborts, then the
   * generator is pulled until it returns, so its `finally` (leaving, disconnecting) has run.
   */
  private async subscribe<T>(start: (api: TestApi) => Promise<AsyncIterable<T>>) {
    const controller = new AbortController();
    const source = await start(createCaller({ user: this.user, services: this.services() }, { signal: controller.signal }));
    const it = source[Symbol.asyncIterator]();
    const iterable: AsyncIterable<T> = { [Symbol.asyncIterator]: () => it };
    const close = async () => {
      this.open.delete(close);
      controller.abort();
      for (let i = 0; i < 20; i++) {
        const r = await it.next().catch(() => ({ done: true }));
        if (r.done) break;
      }
      await tick();
    };
    this.open.add(close);
    return { iterable, close };
  }
}

export interface TrioConfig {
  /** Seconds per seat clock; null for untimed. */
  seconds: number | null;
  incrementSeconds: number;
}

export interface TrioState {
  seats: string[];
  turn: number;
  count: number;
  deadlineAt: number | null;
  out: string[];
  winner: string | null;
  reason: string | null;
}

export type TrioCommand = { type: 'pass' } | { type: 'vote' } | { type: 'timer'; ms: number } | { type: 'win' };

export interface TrioView {
  count: number;
  turn: string;
  mine: string[];
  out: string[];
  deadlineAt: number | null;
}

function nextTurn(state: TrioState, out: string[]): number {
  for (let step = 1; step <= state.seats.length; step++) {
    const i = (state.turn + step) % state.seats.length;
    if (!out.includes(state.seats[i]!)) return i;
  }
  return state.turn;
}

function eliminate(state: TrioState, seat: string, reason: string): TrioState {
  if (state.out.includes(seat)) return state;
  const out = [...state.out, seat];
  const left = state.seats.filter((s) => !out.includes(s));
  const turn = state.seats[state.turn] === seat ? nextTurn(state, out) : state.turn;
  return { ...state, out, turn, winner: left.length === 1 ? left[0]! : null, reason: left.length === 1 ? reason : null };
}

/**
 * A tiny made-up 3-seat mode that proves the engine is mode-agnostic: seats take turns passing,
 * anyone may vote at any revision, timers fire deadlines, and the last seat standing wins.
 */
export const trioMode: Mode<TrioConfig, TrioState, TrioCommand, TrioView> = {
  id: 'trio',
  configSchema: z.object({ seconds: z.number().int().positive().nullable(), incrementSeconds: z.number().int().min(0) }),
  commandSchema: z.discriminatedUnion('type', [
    z.object({ type: z.literal('pass') }),
    z.object({ type: z.literal('vote') }),
    z.object({ type: z.literal('timer'), ms: z.number().int().positive() }),
    z.object({ type: z.literal('win') }),
  ]),
  seats: () => ['a', 'b', 'c'].map((id) => ({ id, team: id, role: 'player', label: id.toUpperCase(), clock: id })),
  minOccupied: () => 2,
  clocks: (config) => {
    if (config.seconds === null) return null;
    const tc = { initialMs: config.seconds * 1000, incrementMs: config.incrementSeconds * 1000 };
    return { a: tc, b: tc, c: tc };
  },
  init: (_config, occupied) => ({ seats: occupied, turn: 0, count: 0, deadlineAt: null, out: [], winner: null, reason: null }),
  ignoresRev: (command) => command.type === 'vote',
  apply(state, actor, command, ctx) {
    switch (command.type) {
      case 'pass': {
        const seat = state.seats[state.turn]!;
        if (!actor.seatIds.includes(seat)) throw new CommandRejected('not_your_turn', "It's not your turn");
        return { state: { ...state, turn: nextTurn(state, state.out) }, turnEndedFor: [seat] };
      }
      case 'vote':
        return { state: { ...state, count: state.count + 1 } };
      case 'timer':
        return { state: { ...state, deadlineAt: ctx.now + command.ms } };
      case 'win':
        return { state: { ...state, winner: actor.seatIds[0]!, reason: 'declared' } };
    }
  },
  runningClocks: (state) => (state.winner ? [] : [state.seats[state.turn]!]),
  deadline: (state) => state.deadlineAt,
  onDeadline: (state) => ({ state: { ...state, count: state.count + 100, deadlineAt: null } }),
  onFlag: (state, clock) => ({ state: eliminate(state, clock, 'timeout') }),
  onAbandon: (state, seatId) => ({ state: eliminate(state, seatId, 'abandoned') }),
  onResume: (state, pausedMs) => ({ ...state, deadlineAt: state.deadlineAt === null ? null : state.deadlineAt + pausedMs }),
  result: (state) => (state.winner ? { kind: 'win', winners: [state.winner], reason: state.reason ?? 'unknown' } : null),
  view: (state, viewer) => ({
    count: state.count,
    turn: state.seats[state.turn]!,
    mine: viewer?.seatIds ?? [],
    out: state.out,
    deadlineAt: state.deadlineAt,
  }),
};
