import { type RoomBoards, WATCH_BOARDS_MAX, type WatchBoardsInput, type WatchGame, type WatchIndex } from '@rok/shared';
import type { Connection } from '../../platform/connection';
import type { ChangeFeed, EventBus } from '../../platform/events';
import { metrics } from '../../platform/metrics';
import { type RoomService, roomGamesTopic, roomTopic } from '../../platform/rooms';
import { watchGameOf } from '../../sessions/boards';
import type { SessionFinishedEvent, SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';

/** Shortest gap between two board feed updates of one room: about 4 per second at most. */
export const BOARD_FEED_INTERVAL_MS = 250;

/** How long a game that just ended stays in the feed, so watchers see the result. */
export const ENDED_LINGER_MS = 30_000;

export const roomBoardsTopic = (roomId: string) => `room-boards:${roomId}`;

interface Projected {
  game: WatchGame;
  /** The session's projection sequence it was made at; 'ended' for a game that just ended. */
  version: number | 'ended';
}

interface Hub {
  roomId: string;
  watchers: number;
  /** Every game in the feed, oldest first. */
  games: Projected[];
  /** The live games' projections by id, reused until their session's `seq` moves. */
  byId: Map<string, Projected>;
  /** Every game in the feed by id, ended ones included. */
  lookup: Map<string, Projected>;
  /** Games with people in the room first, then the rest, oldest first inside each: Watch all order. */
  ranked: Projected[];
  /** Each player's games. */
  byPlayer: Map<string, Projected[]>;
  index: WatchIndex;
  /** What the index lists (ids, status, inRoom): it's sent again only when this changes. */
  indexKey: string;
  /** When the projection was made; the next one waits until BOARD_FEED_INTERVAL_MS after it. */
  madeAt: number;
  /** A pending trailing update, or the expiry of an ended game. */
  timer: unknown;
  feeds: ChangeFeed[];
  /** Games that just ended, until they drop out. */
  ended: Map<string, { game: WatchGame; until: number }>;
}

export interface RoomBoardsDeps {
  events: EventBus;
  rooms: RoomService;
  sessions: SessionService;
  time: TimeSource;
}

/**
 * Mini boards for the live games of a room. One projection per change for the whole room, throttled to
 * BOARD_FEED_INTERVAL_MS and re-projecting only the games that changed; each watcher then gets just the boards it
 * asked for (a page of Watch all, the four beside a game), and nothing when those didn't change.
 */
export class RoomBoardsService {
  private readonly events: EventBus;
  private readonly rooms: RoomService;
  private readonly sessions: SessionService;
  private readonly time: TimeSource;
  private readonly hubs = new Map<string, Hub>();
  private readonly unsubscribe: () => void;

  constructor(deps: RoomBoardsDeps) {
    this.events = deps.events;
    this.rooms = deps.rooms;
    this.sessions = deps.sessions;
    this.time = deps.time;
    this.unsubscribe = this.events.on('session.finished', (e) => this.ended(e));
  }

  /** The boards `selection` picks for `viewerId`: the current ones first, then again whenever they change. */
  async *watch(
    roomId: string,
    viewerId: string,
    selection: WatchBoardsInput,
    connection: Connection | undefined,
    signal: AbortSignal | undefined,
  ): AsyncGenerator<RoomBoards> {
    // Registered before the first yield, so an update made meanwhile isn't missed.
    const changes = this.events.changes(roomBoardsTopic(roomId), signal);
    const hub = this.join(roomId);
    let sent: string | null = null;
    try {
      for (;;) {
        const picked = pick(hub, viewerId, selection);
        const key = `${hub.games.length}|${picked.map((p) => `${p.game.id}:${p.version}:${p.game.inRoom ? 1 : 0}`).join(',')}`;
        if (key !== sent) {
          sent = key;
          yield { roomId, games: picked.map((p) => p.game), total: hub.games.length };
        }
        if ((await changes.next()).done) return;
        await connection?.writable(signal);
      }
    } finally {
      changes.close();
      this.leave(hub);
    }
  }

  /** Every game in the feed without boards; again whenever a game starts or ends, or its players come or go. */
  async *watchIndex(roomId: string, connection: Connection | undefined, signal: AbortSignal | undefined): AsyncGenerator<WatchIndex> {
    const changes = this.events.changes(roomBoardsTopic(roomId), signal);
    const hub = this.join(roomId);
    let sent: string | null = null;
    try {
      for (;;) {
        if (hub.indexKey !== sent) {
          sent = hub.indexKey;
          yield hub.index;
        }
        if ((await changes.next()).done) return;
        await connection?.writable(signal);
      }
    } finally {
      changes.close();
      this.leave(hub);
    }
  }

  stop(): void {
    this.unsubscribe();
    for (const hub of [...this.hubs.values()]) this.close(hub);
  }

  private join(roomId: string): Hub {
    const existing = this.hubs.get(roomId);
    if (existing) {
      existing.watchers++;
      return existing;
    }
    const hub: Hub = {
      roomId,
      watchers: 1,
      games: [],
      byId: new Map(),
      lookup: new Map(),
      ranked: [],
      byPlayer: new Map(),
      index: { roomId, games: [] },
      indexKey: '',
      madeAt: this.time.now(),
      timer: null,
      // Moves change the boards; people coming and going change which games have someone here.
      feeds: [this.events.changes(roomGamesTopic(roomId), undefined), this.events.changes(roomTopic(roomId), undefined)],
      ended: new Map(),
    };
    this.project(hub, hub.madeAt);
    this.hubs.set(roomId, hub);
    for (const feed of hub.feeds) void this.follow(hub, feed);
    return hub;
  }

  private leave(hub: Hub): void {
    if (--hub.watchers > 0) return;
    this.close(hub);
  }

  private close(hub: Hub): void {
    if (this.hubs.get(hub.roomId) === hub) this.hubs.delete(hub.roomId);
    for (const feed of hub.feeds) feed.close();
    this.clearTimer(hub);
  }

  private async follow(hub: Hub, feed: ChangeFeed): Promise<void> {
    for await (const _ of feed) this.touch(hub);
  }

  /** Refreshes now if the last update is old enough, otherwise once the interval is up. */
  private touch(hub: Hub): void {
    if (this.hubs.get(hub.roomId) !== hub) return;
    const now = this.time.now();
    const wait = hub.madeAt + BOARD_FEED_INTERVAL_MS - now;
    if (wait <= 0) {
      this.refresh(hub, now);
      return;
    }
    // A pending trailing update (or an ended game's expiry, which comes later) covers this change.
    this.clearTimer(hub);
    hub.timer = this.time.setTimeout(() => {
      hub.timer = null;
      this.refresh(hub, this.time.now());
    }, wait);
  }

  private refresh(hub: Hub, now: number): void {
    this.clearTimer(hub);
    this.project(hub, now);
    hub.madeAt = now;
    const next = Math.min(...[...hub.ended.values()].map((e) => e.until));
    if (Number.isFinite(next)) hub.timer = this.time.setTimeout(() => this.touch(hub), next - now);
    this.events.notify(roomBoardsTopic(hub.roomId));
  }

  private project(hub: Hub, now: number): void {
    const done = metrics.feedBuild('boards');
    for (const [id, e] of hub.ended) if (e.until <= now) hub.ended.delete(id);
    const byId = new Map<string, Projected>();
    const games: Projected[] = [];
    for (const { id, seq } of this.sessions.activeIn(hub.roomId)) {
      const cached = hub.byId.get(id);
      const projected = cached?.version === seq ? cached : { game: watchGameOf(this.sessions.view(id, null)), version: seq };
      byId.set(id, projected);
      games.push(projected);
    }
    for (const e of hub.ended.values()) if (!byId.has(e.game.id)) games.push({ game: e.game, version: 'ended' });
    games.sort((a, b) => a.game.createdAt - b.game.createdAt);
    const byPlayer = new Map<string, Projected[]>();
    for (const p of games) {
      const inRoom = p.game.seats.some((s) => s.user && this.rooms.isMember(hub.roomId, s.user.id));
      if (p.game.inRoom !== inRoom) p.game = { ...p.game, inRoom };
      for (const seat of p.game.seats) {
        if (!seat.user) continue;
        const list = byPlayer.get(seat.user.id);
        if (list) list.push(p);
        else byPlayer.set(seat.user.id, [p]);
      }
    }
    hub.byId = byId;
    hub.lookup = new Map(games.map((p) => [p.game.id, p]));
    hub.games = games;
    hub.byPlayer = byPlayer;
    hub.ranked = [...games.filter((p) => p.game.inRoom), ...games.filter((p) => !p.game.inRoom)];
    hub.index = {
      roomId: hub.roomId,
      games: games.map(({ game: g }) => ({
        id: g.id,
        mode: g.mode,
        status: g.status,
        seats: g.seats.map(({ id, team, label, user }) => ({ id, team, label, user })),
        tournamentId: g.tournamentId,
        inRoom: g.inRoom,
        createdAt: g.createdAt,
      })),
    };
    hub.indexKey = games.map(({ game: g }) => `${g.id}:${g.status}:${g.inRoom ? 1 : 0}`).join(',');
    done();
  }

  /** Keeps a game that ended in a watched room listed for a while, with its result. Aborted games just go. */
  private ended(e: SessionFinishedEvent): void {
    const hub = e.roomId ? this.hubs.get(e.roomId) : undefined;
    if (!hub || e.result.kind === 'aborted') return;
    hub.ended.set(e.sessionId, { game: watchGameOf(this.sessions.view(e.sessionId, null)), until: this.time.now() + ENDED_LINGER_MS });
  }

  private clearTimer(hub: Hub): void {
    if (hub.timer === null) return;
    this.time.clearTimeout(hub.timer);
    hub.timer = null;
  }
}

/** The boards one watcher asked for: `ids` in that order, else its own games, then Watch all order, up to `limit`. */
function pick(hub: Hub, viewerId: string, { ids, limit, tournamentId }: WatchBoardsInput): Projected[] {
  const fits = (p: Projected) => !tournamentId || p.game.tournamentId === tournamentId;
  if (ids) {
    return ids.flatMap((id) => {
      const p = hub.lookup.get(id);
      return p && fits(p) ? [p] : [];
    });
  }
  const max = limit ?? WATCH_BOARDS_MAX;
  const mine = (hub.byPlayer.get(viewerId) ?? []).filter(fits);
  const picked = mine.slice(0, max);
  for (const p of hub.ranked) {
    if (picked.length >= max) break;
    if (fits(p) && !mine.includes(p)) picked.push(p);
  }
  return picked;
}
