import { type ChallengeView, type LobbySection, MAX_OPEN_CHALLENGES, type ModeSetup, type PublicUser } from '@chessdc/shared';
import { TRPCError } from '@trpc/server';
import type { EventBus } from '../../platform/events';
import { newId } from '../../platform/ids';
import type { Room, RoomService } from '../../platform/rooms';
import type { SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';

interface Challenge {
  view: ChallengeView;
  roomId: string;
  guildId: string | null;
}

export interface LobbyServiceDeps {
  rooms: RoomService;
  events: EventBus;
  sessions: SessionService;
  time: TimeSource;
}

const gone = () => new TRPCError({ code: 'NOT_FOUND', message: 'That challenge is no longer open' });

/**
 * Challenges (in memory, per room) and the room's 'lobby' section: open challenges, tables
 * waiting for players and games being played. A challenge disappears when its room closes or
 * when the challenger (or the one challenged) goes offline.
 */
export class LobbyService {
  private readonly rooms: RoomService;
  private readonly sessions: SessionService;
  private readonly time: TimeSource;
  private readonly challenges = new Map<string, Challenge>();
  private readonly unsubscribe: (() => void)[];

  constructor(deps: LobbyServiceDeps) {
    this.rooms = deps.rooms;
    this.sessions = deps.sessions;
    this.time = deps.time;
    this.rooms.provideSection('lobby', (room) => this.section(room.id));
    this.unsubscribe = [
      deps.events.on('room.closed', ({ roomId }) => this.drop((c) => c.roomId === roomId)),
      deps.events.on('user.presence', ({ userId, online }) => {
        if (!online) this.drop((c) => c.view.from.id === userId || c.view.to?.id === userId);
      }),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
  }

  /** Challenge one room member (`to`) or anyone in the room (`to: null`) to a 1v1 game. */
  challenge(user: PublicUser, room: Room, to: string | null, input: ModeSetup): ChallengeView {
    let target: PublicUser | null = null;
    if (to !== null) {
      if (to === user.id) throw new TRPCError({ code: 'BAD_REQUEST', message: "You can't challenge yourself" });
      target = this.rooms.members(room.id).find((m) => m.id === to) ?? null;
      if (!target) throw new TRPCError({ code: 'NOT_FOUND', message: "They're not in this room anymore" });
    }
    const { mode, config } = this.sessions.parseSetup(input.mode, input.config);
    if (mode.seats(config).length !== 2) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Challenges are for 1v1 games. Open a table instead.' });
    }
    const open = [...this.challenges.values()].filter((c) => c.view.from.id === user.id).length;
    if (open >= MAX_OPEN_CHALLENGES) {
      throw new TRPCError({
        code: 'CONFLICT',
        message: `You can have ${MAX_OPEN_CHALLENGES} open challenges at a time. Cancel one first.`,
      });
    }
    // `config` is the mode's own parse of input.config, so it still matches input.mode.
    const setup = { mode: input.mode, config } as ModeSetup;
    const view: ChallengeView = { id: newId(), from: user, to: target, setup, createdAt: this.time.now() };
    this.challenges.set(view.id, { view, roomId: room.id, guildId: room.guildId });
    this.rooms.changed(room.id);
    return view;
  }

  /** Starts the game. Direct challenges: only the one challenged. Open ones: anyone else in the room. */
  accept(user: PublicUser, id: string): { sessionId: string } {
    const c = this.challenges.get(id);
    if (!c) throw gone();
    const { from, to, setup } = c.view;
    if (from.id === user.id) throw new TRPCError({ code: 'BAD_REQUEST', message: "You can't accept your own challenge" });
    if (to && to.id !== user.id) throw new TRPCError({ code: 'FORBIDDEN', message: 'This challenge is for someone else' });
    if (!this.rooms.isMember(c.roomId, user.id)) throw new TRPCError({ code: 'FORBIDDEN', message: 'Join the room first' });
    const sessionId = this.sessions.startMatch({
      mode: setup.mode,
      config: setup.config,
      players: [from, user],
      roomId: c.roomId,
      guildId: c.guildId,
      origin: { kind: 'challenge', challengeId: id },
    });
    this.challenges.delete(id);
    this.rooms.changed(c.roomId);
    return { sessionId };
  }

  /** The one challenged says no. */
  decline(user: PublicUser, id: string): void {
    const c = this.challenges.get(id);
    if (!c) throw gone();
    if (!c.view.to) throw new TRPCError({ code: 'BAD_REQUEST', message: "Open challenges can't be declined, just leave them" });
    if (c.view.to.id !== user.id) throw new TRPCError({ code: 'FORBIDDEN', message: 'This challenge is for someone else' });
    this.remove(id, c);
  }

  /** The challenger takes it back. */
  cancel(user: PublicUser, id: string): void {
    const c = this.challenges.get(id);
    if (!c) throw gone();
    if (c.view.from.id !== user.id) throw new TRPCError({ code: 'FORBIDDEN', message: "You can't cancel someone else's challenge" });
    this.remove(id, c);
  }

  section(roomId: string): LobbySection {
    const challenges = [...this.challenges.values()].filter((c) => c.roomId === roomId).map((c) => c.view);
    const sessions = this.sessions.summaries(roomId);
    return {
      challenges,
      tables: sessions.filter((s) => s.status === 'waiting'),
      live: sessions.filter((s) => s.status === 'active'),
    };
  }

  private remove(id: string, c: Challenge): void {
    this.challenges.delete(id);
    this.rooms.changed(c.roomId);
  }

  private drop(match: (c: Challenge) => boolean): void {
    const rooms = new Set<string>();
    for (const [id, c] of this.challenges) {
      if (!match(c)) continue;
      this.challenges.delete(id);
      rooms.add(c.roomId);
    }
    for (const roomId of rooms) this.rooms.changed(roomId);
  }
}
