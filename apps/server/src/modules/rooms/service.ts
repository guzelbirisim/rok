import type { RoomBoards, WatchGame } from '@rok/shared';
import type { ChangeFeed, EventBus } from '../../platform/events';
import { roomTopic } from '../../platform/rooms';
import { watchGameOf } from '../../sessions/boards';
import type { SessionFinishedEvent, SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';

/** Shortest gap between two board feed updates of one room: about 4 per second at most. */
export const BOARD_FEED_INTERVAL_MS = 250;

/** How long a game that just ended stays in the feed, so watchers see the result. */
export const ENDED_LINGER_MS = 30_000;

export const roomBoardsTopic = (roomId: string) => `room-boards:${roomId}`;

interface Hub {
  roomId: string;
  watchers: number;
  snapshot: RoomBoards;
  /** When the snapshot was made; the next one waits until BOARD_FEED_INTERVAL_MS after it. */
  madeAt: number;
  /** A pending trailing update, or the expiry of an ended game. */
  timer: unknown;
  roomChanges: ChangeFeed;
  /** Games that just ended, until they drop out. */
  ended: Map<string, { game: WatchGame; until: number }>;
}

export interface RoomBoardsDeps {
  events: EventBus;
  sessions: SessionService;
  time: TimeSource;
}

/**
 * Mini boards for every live game in a room. One projection per room change, shared by everyone
 * watching that room and throttled to BOARD_FEED_INTERVAL_MS, so its cost doesn't grow with watchers.
 */
export class RoomBoardsService {
  private readonly events: EventBus;
  private readonly sessions: SessionService;
  private readonly time: TimeSource;
  private readonly hubs = new Map<string, Hub>();
  private readonly unsubscribe: () => void;

  constructor(deps: RoomBoardsDeps) {
    this.events = deps.events;
    this.sessions = deps.sessions;
    this.time = deps.time;
    this.unsubscribe = this.events.on('session.finished', (e) => this.ended(e));
  }

  /** Snapshots for `roomId`: the current one first, then the latest after each throttled change. */
  async *watch(roomId: string, signal: AbortSignal | undefined): AsyncGenerator<RoomBoards> {
    // Registered before the first yield, so an update made meanwhile isn't missed.
    const changes = this.events.changes(roomBoardsTopic(roomId), signal);
    const hub = this.join(roomId);
    try {
      yield hub.snapshot;
      for await (const _ of changes) yield hub.snapshot;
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
    const now = this.time.now();
    const hub: Hub = {
      roomId,
      watchers: 1,
      snapshot: { roomId, games: [] },
      madeAt: now,
      timer: null,
      roomChanges: this.events.changes(roomTopic(roomId), undefined),
      ended: new Map(),
    };
    hub.snapshot = this.project(hub, now);
    this.hubs.set(roomId, hub);
    void this.follow(hub);
    return hub;
  }

  private leave(hub: Hub): void {
    if (--hub.watchers > 0) return;
    this.close(hub);
  }

  private close(hub: Hub): void {
    if (this.hubs.get(hub.roomId) === hub) this.hubs.delete(hub.roomId);
    hub.roomChanges.close();
    this.clearTimer(hub);
  }

  /** Sessions publish to their room on every change (moves, clocks, endings); each one refreshes the boards. */
  private async follow(hub: Hub): Promise<void> {
    for await (const _ of hub.roomChanges) this.touch(hub);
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
    hub.snapshot = this.project(hub, now);
    hub.madeAt = now;
    const next = Math.min(...[...hub.ended.values()].map((e) => e.until));
    if (Number.isFinite(next)) hub.timer = this.time.setTimeout(() => this.touch(hub), next - now);
    this.events.notify(roomBoardsTopic(hub.roomId));
  }

  private project(hub: Hub, now: number): RoomBoards {
    for (const [id, e] of hub.ended) if (e.until <= now) hub.ended.delete(id);
    const live = this.sessions.spectatorViews(hub.roomId).map(watchGameOf);
    const ended = [...hub.ended.values()].map((e) => e.game).filter((g) => !live.some((l) => l.id === g.id));
    return { roomId: hub.roomId, games: [...live, ...ended].sort((a, b) => a.createdAt - b.createdAt) };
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
