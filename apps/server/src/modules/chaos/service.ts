import { CHAOS_DEFAULT_TIME, CHAOS_QUEUE_COUNTDOWN_MS, type ChaosQueueSetup, type ChaosQueueView, type PublicUser } from '@rok/shared';
import { TRPCError } from '@trpc/server';
import { UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import type { Room, RoomService } from '../../platform/rooms';
import { WINNER_STAYS_SOURCE } from '../../sessions/schema';
import type { SessionFinishedEvent, SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';

const DEFAULT_SETUP: ChaosQueueSetup = { mutators: 'roll', timeControl: CHAOS_DEFAULT_TIME };

interface Queue {
  room: Room;
  setup: ChaosQueueSetup;
  line: PublicUser[];
  game: { sessionId: string; players: PublicUser[] } | null;
  next: { players: PublicUser[]; startsAt: number; timer: unknown } | null;
  streak: { user: PublicUser; wins: number } | null;
  notice: string | null;
}

export interface ChaosQueueDeps {
  rooms: RoomService;
  events: EventBus;
  sessions: SessionService;
  time: TimeSource;
}

/**
 * Winner stays: one line of players per room taking turns at Chaos duels. The first two play;
 * afterwards the winner stays at the front and the loser goes to the back (a draw sends both back),
 * and the next duel starts CHAOS_QUEUE_COUNTDOWN_MS later unless one of its players leaves. Kept in
 * memory only, and shown in the room snapshot as the `chaosQueue` section.
 */
export class ChaosQueueService {
  private readonly rooms: RoomService;
  private readonly sessions: SessionService;
  private readonly time: TimeSource;
  private readonly queues = new Map<string, Queue>();
  private readonly unsubscribe: (() => void)[];

  constructor(deps: ChaosQueueDeps) {
    this.rooms = deps.rooms;
    this.sessions = deps.sessions;
    this.time = deps.time;
    this.rooms.provideSection('chaosQueue', (room) => ({ shared: this.view(room.id) }));
    this.unsubscribe = [
      deps.events.on('session.finished', (e) => this.finished(e)),
      deps.events.on('room.closed', ({ roomId }) => this.drop(roomId)),
      deps.events.on('user.presence', ({ userId, online }) => {
        if (online) return;
        for (const queue of [...this.queues.values()]) this.remove(queue, userId);
      }),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
    for (const roomId of [...this.queues.keys()]) this.drop(roomId);
  }

  /** Gets in line. The first one in sets the duel settings (`setup`), later ones keep them. */
  join(user: PublicUser, room: Room, setup?: ChaosQueueSetup): ChaosQueueView {
    let queue = this.queues.get(room.id);
    if (!queue) {
      queue = { room, setup: setup ?? DEFAULT_SETUP, line: [], game: null, next: null, streak: null, notice: null };
      this.queues.set(room.id, queue);
    }
    if (!queue.line.some((u) => u.id === user.id)) queue.line.push(user);
    this.refresh(queue);
    return this.view(room.id)!;
  }

  /** Steps out of line; a countdown to your duel stops. A duel you're playing goes on, but you won't come back. */
  leave(user: PublicUser, roomId: string): ChaosQueueView | null {
    const queue = this.queues.get(roomId);
    if (queue) this.remove(queue, user.id);
    return this.view(roomId);
  }

  /** Anyone in line may change the settings; they apply from the next duel. */
  configure(user: PublicUser, roomId: string, setup: ChaosQueueSetup): ChaosQueueView {
    const queue = this.queues.get(roomId);
    if (!queue?.line.some((u) => u.id === user.id)) throw new UserError('FORBIDDEN', /*i18n*/ 'Join the line first');
    queue.setup = setup;
    this.rooms.changed(roomId);
    return this.view(roomId)!;
  }

  view(roomId: string): ChaosQueueView | null {
    const queue = this.queues.get(roomId);
    if (!queue) return null;
    return {
      setup: queue.setup,
      line: queue.line,
      game: queue.game,
      next: queue.next && { players: queue.next.players, startsAt: queue.next.startsAt },
      streak: queue.streak,
      notice: queue.notice,
    };
  }

  private remove(queue: Queue, userId: string): void {
    if (!queue.line.some((u) => u.id === userId)) return;
    queue.line = queue.line.filter((u) => u.id !== userId);
    if (queue.streak?.user.id === userId) queue.streak = null;
    this.refresh(queue);
  }

  /** Keeps the countdown in step with the line: one for the first two whenever no duel is on. Drops an empty queue. */
  private refresh(queue: Queue): void {
    const roomId = queue.room.id;
    const pair = queue.line.slice(0, 2);
    const next = queue.next;
    if (next && (queue.game || pair.length < 2 || next.players.some((p, i) => p.id !== pair[i]?.id))) {
      this.time.clearTimeout(next.timer);
      queue.next = null;
    }
    if (!queue.game && !queue.next && pair.length === 2) {
      const timer = this.time.setTimeout(() => this.startNext(queue), CHAOS_QUEUE_COUNTDOWN_MS);
      queue.next = { players: pair, startsAt: this.time.now() + CHAOS_QUEUE_COUNTDOWN_MS, timer };
    }
    if (queue.line.length === 0 && !queue.game) this.queues.delete(roomId);
    this.rooms.changed(roomId);
  }

  private startNext(queue: Queue): void {
    if (this.queues.get(queue.room.id) !== queue || !queue.next) return;
    queue.next = null;
    // Someone who left the room since doesn't get pulled into a duel.
    const gone = queue.line.filter((u) => !this.rooms.isMember(queue.room.id, u.id));
    if (gone.length > 0) {
      queue.line = queue.line.filter((u) => !gone.includes(u));
      this.refresh(queue);
      return;
    }
    const players = queue.line.slice(0, 2);
    try {
      const sessionId = this.sessions.startMatch({
        mode: 'chaos',
        config: { mutators: queue.setup.mutators, timeControl: queue.setup.timeControl, color: 'random', winnerStays: true },
        players,
        roomId: queue.room.id,
        guildId: queue.room.guildId,
        origin: { kind: 'external', source: WINNER_STAYS_SOURCE },
      });
      queue.game = { sessionId, players };
      queue.notice = null;
    } catch (err) {
      // Usually one of them is in too many games: they wait at the back, and the next two get a go.
      // A drain for an update is nobody's fault: the same two try again after the next countdown.
      queue.notice = err instanceof TRPCError ? err.message : "The duel couldn't start";
      if (!(err instanceof TRPCError && err.code === 'SERVICE_UNAVAILABLE')) queue.line = [...queue.line.slice(2), ...players];
    }
    this.refresh(queue);
  }

  private finished(e: SessionFinishedEvent): void {
    const queue = e.roomId ? this.queues.get(e.roomId) : undefined;
    if (!queue || queue.game?.sessionId !== e.sessionId) return;
    const players = queue.game.players;
    queue.game = null;
    const winnerId = e.result.kind === 'win' ? e.seats.find((s) => e.result.winners.includes(s.team))?.user?.id : undefined;
    const stillIn = (p: PublicUser) => queue.line.some((u) => u.id === p.id);
    const rest = queue.line.filter((u) => !players.some((p) => p.id === u.id));
    const winner = players.find((p) => p.id === winnerId && stillIn(p));
    const backOfLine = players.filter((p) => p !== winner && stillIn(p));
    queue.line = [...(winner ? [winner] : []), ...rest, ...backOfLine];
    if (winnerId) {
      const wins = queue.streak?.user.id === winnerId ? queue.streak.wins + 1 : 1;
      queue.streak = winner ? { user: winner, wins } : null;
    } else queue.streak = null;
    this.refresh(queue);
  }

  private drop(roomId: string): void {
    const queue = this.queues.get(roomId);
    if (!queue) return;
    if (queue.next) this.time.clearTimeout(queue.next.timer);
    this.queues.delete(roomId);
    this.rooms.changed(roomId);
  }
}
