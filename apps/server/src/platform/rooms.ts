import { setTimeout as sleep } from 'node:timers/promises';
import {
  assignRoom,
  type PublicUser,
  type RoomExperiments,
  type RoomRef,
  type RoomSections,
  type RoomSnapshot,
  roomIdOf,
} from '@rok/shared';
import { UserError } from '../i18n';
import type { DeployState } from './deploy';
import type { DiscordApi } from './discord';
import type { EventBus } from './events';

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

interface LiveRoom {
  room: Room;
  /** userId → member + number of open connections in this room */
  members: Map<string, { user: PublicUser; connections: number }>;
  /** Pending discard while the room is empty. */
  closeTimer: NodeJS.Timeout | null;
  /** Variants and surveys, worked out once: they depend only on the room id. */
  experiments: RoomExperiments;
}

type SectionProvider<K extends keyof RoomSections> = (room: Room) => RoomSections[K];

export const roomTopic = (roomId: string) => `room:${roomId}`;

/** How long an empty room (and an offline user's state) survives a reconnect. */
export const DEFAULT_ROOM_GRACE_MS = 30_000;

/**
 * Rooms and presence. Someone is "in" a room while they hold a room subscription open.
 * Features contribute snapshot sections (challenges, tables, tournaments) via `provideSection`
 * and call `changed(roomId)` when their section changes. Empty rooms and offline users get a
 * grace period so a page reload or network blip doesn't drop anyone's challenges or games.
 */
export class RoomService {
  private readonly live = new Map<string, LiveRoom>();
  private readonly connections = new Map<string, number>();
  private readonly offlineTimers = new Map<string, NodeJS.Timeout>();
  private readonly sections = new Map<keyof RoomSections, SectionProvider<keyof RoomSections>>();
  private readonly discord: DiscordApi;
  private readonly events: EventBus;
  private readonly deploy: DeployState;
  private readonly graceMs: number;

  constructor(discord: DiscordApi, events: EventBus, deploy: DeployState, graceMs = DEFAULT_ROOM_GRACE_MS) {
    this.discord = discord;
    this.events = events;
    this.deploy = deploy;
    this.graceMs = graceMs;
    // Every room shows the drain banner, so every snapshot changes with it.
    events.on('server.drain', () => {
      for (const roomId of this.live.keys()) this.changed(roomId);
    });
  }

  /** Checks the user may be in the room (Discord: listed in the activity instance) and describes it. */
  async resolve(user: PublicUser, ref: RoomRef, signal?: AbortSignal): Promise<Room> {
    const id = roomIdOf(ref);
    if (ref.kind === 'web') return this.live.get(id)?.room ?? { id, ref, guildId: null, channelId: null };
    // The instance can lag a moment behind the client launching, so check twice.
    let instance = await this.discord.getActivityInstance(ref.instanceId, signal);
    if (!instance?.users.includes(user.id)) {
      await sleep(1500, undefined, { signal });
      instance = await this.discord.getActivityInstance(ref.instanceId, signal);
    }
    if (!instance?.users.includes(user.id)) throw new UserError('FORBIDDEN', /*i18n*/ "You're not in this Activity");
    return { id, ref, guildId: instance.location.guild_id ?? null, channelId: instance.location.channel_id };
  }

  /** Marks one connection of `user` as present in `room`. Returns an idempotent leave function. */
  enter(room: Room, user: PublicUser): () => void {
    let live = this.live.get(room.id);
    if (!live) {
      live = { room, members: new Map(), closeTimer: null, experiments: assignRoom(room.id) };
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

  get(roomId: string): Room | undefined {
    return this.live.get(roomId)?.room;
  }

  members(roomId: string): PublicUser[] {
    return [...(this.live.get(roomId)?.members.values() ?? [])].map((m) => m.user);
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

  /** True while the user has a room connection open, or closed one less than the grace period ago. */
  isOnline(userId: string): boolean {
    return this.connections.has(userId) || this.offlineTimers.has(userId);
  }

  provideSection<K extends keyof RoomSections>(key: K, provider: SectionProvider<K>): void {
    if (this.sections.has(key)) throw new Error(`Room section ${String(key)} is already provided`);
    this.sections.set(key, provider as SectionProvider<keyof RoomSections>);
  }

  snapshot(roomId: string): RoomSnapshot | null {
    const live = this.live.get(roomId);
    if (!live) return null;
    const sections: Partial<RoomSections> = {};
    for (const [key, provide] of this.sections) (sections as Record<string, unknown>)[key] = provide(live.room);
    return {
      roomId,
      communityId: communityOf(live.room),
      kind: live.room.ref.kind,
      members: this.members(roomId),
      experiments: live.experiments,
      sections,
      server: this.deploy.info(),
    };
  }

  /** Tell room watchers to fetch a fresh snapshot (coalesced). */
  changed(roomId: string): void {
    this.events.notify(roomTopic(roomId));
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
