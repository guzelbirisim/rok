import { setTimeout as sleep } from 'node:timers/promises';
import {
  assignRoom,
  type PublicUser,
  ROOM_MEMBERS_PREVIEW,
  type RoomExperiments,
  type RoomRef,
  type RoomSections,
  type RoomSnapshot,
  roomIdOf,
} from '@rok/shared';
import { UserError } from '../i18n';
import type { DeployState } from './deploy';
import type { ActivityInstance, DiscordApi } from './discord';
import type { EventBus } from './events';
import { metrics } from './metrics';

export interface Room {
  readonly id: string;
  readonly ref: RoomRef;
  /** Verified through Discord's activity-instance API; null for website rooms and DMs. */
  readonly guildId: string | null;
  readonly channelId: string | null;
}

/**
 * The lasting group a room belongs to: its Discord server, else its Discord channel (DMs and group
 * DMs), else the room itself (website rooms). An Activity instance ends when everyone closes Rok and
 * the next launch (or another channel) gets a new one, so things people come back to belong here.
 */
export function communityOf(room: Pick<Room, 'id' | 'guildId' | 'channelId'>): string {
  return room.guildId ?? room.channelId ?? room.id;
}

/**
 * One section of a room snapshot, built once per change and shared by everyone watching. `forViewer`, when
 * given, makes one viewer's copy (their own challenges, their game) from what the build already worked out:
 * it runs for every watcher on every change, so it must stay cheap.
 */
export interface BuiltSection<K extends keyof RoomSections> {
  shared: RoomSections[K];
  forViewer?: (userId: string) => RoomSections[K];
}

type SectionProvider<K extends keyof RoomSections> = (room: Room) => BuiltSection<K>;

/** A room snapshot and the per-viewer parts of its sections, valid until the room changes. */
interface Built {
  snapshot: RoomSnapshot;
  viewers: [keyof RoomSections, (userId: string) => RoomSections[keyof RoomSections]][];
}

interface LiveRoom {
  room: Room;
  /** userId → member + number of open connections in this room, in the order they came in. */
  members: Map<string, { user: PublicUser; connections: number }>;
  /** Pending discard while the room is empty. */
  closeTimer: NodeJS.Timeout | null;
  /** Variants and surveys, worked out once: they depend only on the room id. */
  experiments: RoomExperiments;
  /** Grows with every change, so features can keep work per state of the room (`version`). */
  version: number;
  /** The current snapshot; null once something changed. */
  built: Built | null;
  /** When watchers were last told about a change. */
  toldAt: number;
  /** A pending, throttled tell. */
  tellTimer: NodeJS.Timeout | null;
}

export const roomTopic = (roomId: string) => `room:${roomId}`;
/** Every change to a game in the room, moves included: what the mini boards follow. Room snapshots don't. */
export const roomGamesTopic = (roomId: string) => `room-games:${roomId}`;

/** How long an empty room (and an offline user's state) survives a reconnect. */
export const DEFAULT_ROOM_GRACE_MS = 30_000;

/**
 * Shortest gap between two snapshots of one room: the bigger the room, the more a snapshot costs (one message
 * per person) and the more often something changes, so the longer changes are gathered into one.
 */
export function roomThrottleMs(members: number): number {
  if (members < 50) return 250;
  if (members < 500) return 1_000;
  return 2_000;
}

/** A Discord instance lookup this recent answers everyone launching into the instance. */
const INSTANCE_FRESH_MS = 3_000;
/** Discord can list a user a moment after their client launched: look again once after this. */
const INSTANCE_RECHECK_MS = 1_500;

/**
 * Rooms and presence. Someone is "in" a room while they hold a room subscription open.
 * Features contribute snapshot sections (challenges, tables, tournaments) via `provideSection`
 * and call `changed(roomId)` when their section changes. Empty rooms and offline users get a
 * grace period so a page reload or network blip doesn't drop anyone's challenges or games.
 *
 * One snapshot is built per change and shared by everyone in the room; watchers hear about changes
 * at most once per `roomThrottleMs`, so a busy room of thousands costs a handful of messages a second.
 */
export class RoomService {
  private readonly live = new Map<string, LiveRoom>();
  private readonly connections = new Map<string, number>();
  private readonly offlineTimers = new Map<string, NodeJS.Timeout>();
  private readonly sections = new Map<keyof RoomSections, SectionProvider<keyof RoomSections>>();
  /** Discord instance lookups by instance id: one answer shared by everyone launching at once. */
  private readonly instances = new Map<string, { at: number; answer: Promise<ActivityInstance | null> }>();
  private readonly discord: DiscordApi;
  private readonly events: EventBus;
  private readonly deploy: DeployState;
  private readonly graceMs: number;
  private readonly throttle: (members: number) => number;

  constructor(
    discord: DiscordApi,
    events: EventBus,
    deploy: DeployState,
    graceMs = DEFAULT_ROOM_GRACE_MS,
    throttle: (members: number) => number = roomThrottleMs,
  ) {
    this.discord = discord;
    this.events = events;
    this.deploy = deploy;
    this.graceMs = graceMs;
    this.throttle = throttle;
    // Every room shows the drain banner, so every snapshot changes with it.
    events.on('server.drain', () => {
      for (const roomId of this.live.keys()) this.changed(roomId);
    });
  }

  /** Checks the user may be in the room (Discord: listed in the activity instance) and describes it. */
  async resolve(user: PublicUser, ref: RoomRef, signal?: AbortSignal): Promise<Room> {
    const id = roomIdOf(ref);
    if (ref.kind === 'web') return this.live.get(id)?.room ?? { id, ref, guildId: null, channelId: null };
    let instance = await this.instance(ref.instanceId, Date.now() - INSTANCE_FRESH_MS);
    // The instance can lag a moment behind the client launching, so check twice.
    if (!instance?.users.includes(user.id)) {
      const seenAt = Date.now();
      await sleep(INSTANCE_RECHECK_MS, undefined, { signal });
      instance = await this.instance(ref.instanceId, seenAt);
    }
    if (!instance?.users.includes(user.id)) throw new UserError('FORBIDDEN', /*i18n*/ "You're not in this Activity");
    return { id, ref, guildId: instance.location.guild_id ?? null, channelId: instance.location.channel_id };
  }

  /**
   * The instance as Discord described it in a lookup started at `notBefore` or later. Everyone launching into
   * one instance at once (a channel after a deploy) shares one call instead of making one each.
   */
  private instance(instanceId: string, notBefore: number): Promise<ActivityInstance | null> {
    const cached = this.instances.get(instanceId);
    if (cached && cached.at >= notBefore) return cached.answer;
    const now = Date.now();
    for (const [id, entry] of this.instances) if (entry.at < now - INSTANCE_FRESH_MS) this.instances.delete(id);
    const answer = this.discord.getActivityInstance(instanceId);
    const entry = { at: now, answer };
    this.instances.set(instanceId, entry);
    answer.catch(() => {
      if (this.instances.get(instanceId) === entry) this.instances.delete(instanceId);
    });
    return answer;
  }

  /** Marks one connection of `user` as present in `room`. Returns an idempotent leave function. */
  enter(room: Room, user: PublicUser): () => void {
    let live = this.live.get(room.id);
    if (!live) {
      live = {
        room,
        members: new Map(),
        closeTimer: null,
        experiments: assignRoom(room.id),
        version: 0,
        built: null,
        toldAt: 0,
        tellTimer: null,
      };
      this.live.set(room.id, live);
    }
    if (live.closeTimer) {
      clearTimeout(live.closeTimer);
      live.closeTimer = null;
    }
    const member = live.members.get(user.id);
    if (member) member.connections++;
    else live.members.set(user.id, { user, connections: 1 });
    this.connect(user.id);
    if (!member) this.changed(room.id);

    let left = false;
    return () => {
      if (left) return;
      left = true;
      this.leave(room.id, user.id);
      this.disconnect(user.id);
    };
  }

  /** Rooms open right now, for metrics. */
  get size(): number {
    return this.live.size;
  }

  /** People in the largest room, for metrics. */
  largest(): number {
    let max = 0;
    for (const live of this.live.values()) max = Math.max(max, live.members.size);
    return max;
  }

  get(roomId: string): Room | undefined {
    return this.live.get(roomId)?.room;
  }

  /** Everyone in the room, in the order they came in. */
  members(roomId: string): PublicUser[] {
    return [...(this.live.get(roomId)?.members.values() ?? [])].map((m) => m.user);
  }

  /** Changes whenever the room does: a key for work kept until the next change (-1 for a closed room). */
  version(roomId: string): number {
    return this.live.get(roomId)?.version ?? -1;
  }

  isMember(roomId: string, userId: string): boolean {
    return this.live.get(roomId)?.members.has(userId) ?? false;
  }

  /** Open rooms of a community (see `communityOf`). */
  roomsIn(communityId: string): Room[] {
    return [...this.live.values()].filter((l) => communityOf(l.room) === communityId).map((l) => l.room);
  }

  /** Rooms the user is currently in. Discord rooms carry verified guild/channel ids. */
  roomsOfUser(userId: string): Room[] {
    return [...this.live.values()].filter((l) => l.members.has(userId)).map((l) => l.room);
  }

  /** The Discord server of the user's current verified room, if any. */
  guildOf(userId: string): string | null {
    return this.roomsOfUser(userId).find((r) => r.guildId)?.guildId ?? null;
  }

  /** The Discord server a 'guild' board is for (PRECONDITION_FAILED outside one), or null for 'global'. */
  scopeGuild(userId: string, scope: 'guild' | 'global'): string | null {
    if (scope === 'global') return null;
    const guildId = this.guildOf(userId);
    if (!guildId) throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Open Rok in a Discord server to see its board');
    return guildId;
  }

  /** True while the user has a room connection open, or closed one less than the grace period ago. */
  isOnline(userId: string): boolean {
    return this.connections.has(userId) || this.offlineTimers.has(userId);
  }

  provideSection<K extends keyof RoomSections>(key: K, provider: SectionProvider<K>): void {
    if (this.sections.has(key)) throw new Error(`Room section ${String(key)} is already provided`);
    this.sections.set(key, provider as unknown as SectionProvider<keyof RoomSections>);
  }

  /** A fresh snapshot of the room as `viewerId` sees it (as anyone sees it without one). */
  snapshot(roomId: string, viewerId?: string): RoomSnapshot | null {
    const live = this.live.get(roomId);
    return live ? viewOf(this.build(live), viewerId) : null;
  }

  /** What `rooms.watch` sends: the room's current shared snapshot, with the viewer's own parts. */
  snapshotFor(roomId: string, viewerId: string): RoomSnapshot | null {
    const live = this.live.get(roomId);
    if (!live) return null;
    live.built ??= this.build(live);
    return viewOf(live.built, viewerId);
  }

  /** The room changed: the next snapshot is built fresh, and watchers hear about it (throttled, see roomThrottleMs). */
  changed(roomId: string): void {
    const live = this.live.get(roomId);
    if (!live) {
      this.events.notify(roomTopic(roomId));
      return;
    }
    live.version++;
    live.built = null;
    if (live.tellTimer) return;
    const wait = live.toldAt + this.throttle(live.members.size) - Date.now();
    if (wait <= 0) {
      this.tell(live);
      return;
    }
    live.tellTimer = setTimeout(() => {
      live.tellTimer = null;
      this.tell(live);
    }, wait);
    live.tellTimer.unref();
  }

  private tell(live: LiveRoom): void {
    live.toldAt = Date.now();
    this.events.notify(roomTopic(live.room.id));
  }

  private build(live: LiveRoom): Built {
    const done = metrics.feedBuild('room');
    const sections: Partial<RoomSections> = {};
    const viewers: Built['viewers'] = [];
    for (const [key, provide] of this.sections) {
      const built = provide(live.room);
      (sections as Record<string, unknown>)[key] = built.shared;
      if (built.forViewer) viewers.push([key, built.forViewer]);
    }
    const members: PublicUser[] = [];
    for (const m of live.members.values()) {
      if (members.length === ROOM_MEMBERS_PREVIEW) break;
      members.push(m.user);
    }
    const snapshot: RoomSnapshot = {
      roomId: live.room.id,
      communityId: communityOf(live.room),
      kind: live.room.ref.kind,
      members,
      memberCount: live.members.size,
      experiments: live.experiments,
      sections,
      server: this.deploy.info(),
    };
    done();
    return { snapshot, viewers };
  }

  private leave(roomId: string, userId: string): void {
    const live = this.live.get(roomId);
    const member = live?.members.get(userId);
    if (!live || !member) return;
    if (--member.connections > 0) return;
    live.members.delete(userId);
    this.changed(roomId);
    if (live.members.size > 0) return;
    live.closeTimer = setTimeout(() => {
      if (this.live.get(roomId) !== live || live.members.size > 0) return;
      clearTimeout(live.tellTimer ?? undefined);
      this.live.delete(roomId);
      this.events.emit('room.closed', { roomId });
    }, this.graceMs);
    live.closeTimer.unref();
  }

  private connect(userId: string): void {
    const before = this.connections.get(userId) ?? 0;
    this.connections.set(userId, before + 1);
    const pendingOffline = this.offlineTimers.get(userId);
    if (pendingOffline) {
      clearTimeout(pendingOffline);
      this.offlineTimers.delete(userId);
    } else if (before === 0) {
      this.events.emit('user.presence', { userId, online: true });
    }
  }

  private disconnect(userId: string): void {
    const after = (this.connections.get(userId) ?? 1) - 1;
    if (after > 0) {
      this.connections.set(userId, after);
      return;
    }
    this.connections.delete(userId);
    const timer = setTimeout(() => {
      this.offlineTimers.delete(userId);
      if (!this.connections.has(userId)) this.events.emit('user.presence', { userId, online: false });
    }, this.graceMs);
    timer.unref();
    this.offlineTimers.set(userId, timer);
  }
}

/** The snapshot with the viewer's own parts of each section; the shared one when there are none (or no viewer). */
function viewOf(built: Built, viewerId: string | undefined): RoomSnapshot {
  if (viewerId === undefined || built.viewers.length === 0) return built.snapshot;
  const sections: Partial<RoomSections> = { ...built.snapshot.sections };
  for (const [key, forViewer] of built.viewers) (sections as Record<string, unknown>)[key] = forViewer(viewerId);
  return { ...built.snapshot, sections };
}
