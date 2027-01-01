import type { TimeSource } from '../sessions/time';
import type { EventBus } from './events';

declare module './events' {
  interface AppEvents {
    /** Someone opened Rok anywhere (Discord or website, in a room or not), or has been gone past the grace. */
    'player.presence': { userId: string; online: boolean };
  }
}

/** Topic of things every open page shows: how many are online, the Open Arena, Find an opponent being open. */
export const HUB_TOPIC = 'hub';
/** Topic of one player's own hub: their search, invites and game. */
export const hubTopic = (userId: string) => `hub:${userId}`;

/** Long enough for a page reload; short enough that nobody waits on someone who left. */
export const PRESENCE_GRACE_MS = 10_000;
/** The online count goes out at most this often, whoever comes and goes. */
export const ONLINE_COUNT_INTERVAL_MS = 5_000;

/**
 * Who has Rok open, in any room or none (`RoomService` knows who is in a room). Every signed-in page holds one
 * connection through `hub.watch`.
 */
export class PresenceService {
  private readonly events: EventBus;
  private readonly time: TimeSource;
  private readonly connections = new Map<string, number>();
  private readonly leaving = new Map<string, unknown>();
  private tellTimer: unknown = null;

  constructor({ events, time }: { events: EventBus; time: TimeSource }) {
    this.events = events;
    this.time = time;
  }

  /** People online, each once however many pages they have open. */
  get online(): number {
    return this.connections.size + this.leaving.size;
  }

  /** Has a page connected this very moment. */
  isHere(userId: string): boolean {
    return this.connections.has(userId);
  }

  /** Connected, or was less than the grace period ago. */
  isOnline(userId: string): boolean {
    return this.connections.has(userId) || this.leaving.has(userId);
  }

  /** Counts one open page; returns an idempotent leave function. */
  enter(userId: string): () => void {
    const before = this.connections.get(userId) ?? 0;
    this.connections.set(userId, before + 1);
    const pending = this.leaving.get(userId);
    if (pending !== undefined) {
      this.time.clearTimeout(pending);
      this.leaving.delete(userId);
    } else if (before === 0) this.moved(userId, true);
    let left = false;
    return () => {
      if (left) return;
      left = true;
      this.leave(userId);
    };
  }

  stop(): void {
    for (const timer of this.leaving.values()) this.time.clearTimeout(timer);
    if (this.tellTimer !== null) this.time.clearTimeout(this.tellTimer);
  }

  private leave(userId: string): void {
    const after = (this.connections.get(userId) ?? 1) - 1;
    if (after > 0) {
      this.connections.set(userId, after);
      return;
    }
    this.connections.delete(userId);
    const timer = this.time.setTimeout(() => {
      this.leaving.delete(userId);
      this.moved(userId, false);
    }, PRESENCE_GRACE_MS);
    this.leaving.set(userId, timer);
  }

  private moved(userId: string, online: boolean): void {
    this.events.emit('player.presence', { userId, online });
    this.tellTimer ??= this.time.setTimeout(() => {
      this.tellTimer = null;
      this.events.notify(HUB_TOPIC);
    }, ONLINE_COUNT_INTERVAL_MS);
  }
}
