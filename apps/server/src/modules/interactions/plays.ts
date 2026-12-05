import { and, asc, eq, lt } from 'drizzle-orm';
import type { Db } from '../../db/client';
import type { EventBus } from '../../platform/events';
import { communityOf, type RoomService } from '../../platform/rooms';
import type { SessionFinishedEvent, SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import { dayNumberAt } from '../daily/schedule';
import type { TournamentEvent } from '../tournaments/service';
import type { UsersService } from '../users/service';
import { clockOf, type LiveGame } from './feed';
import { type CommunityPlay, communityPlays } from './schema';

/** A play and when it was written down (the game's or tournament's end, or a tournament's start). */
export type DayPlay = CommunityPlay & { at: number };

declare module '../../platform/events' {
  interface AppEvents {
    /** Something a community's Discord posts tell changed: a game started or ended, a tournament started or ended. */
    'community.played': { communityId: string };
  }
}

/** Days of plays kept: today, yesterday (for the next-day summary) and the day before (late launches). */
const KEEP_DAYS = 3;

export interface CommunityPlaysDeps {
  db: Db;
  events: EventBus;
  rooms: RoomService;
  sessions: SessionService;
  users: UsersService;
  time: TimeSource;
}

/**
 * What each Discord community (server, else DM or group DM channel) plays: finished games and
 * tournaments are written down for a few days, for the launch card and the next-day summary, and
 * games being played are read from the live sessions. Only user ids are kept; names are looked up
 * when a post is written. Website-only rooms belong to no Discord community and are skipped.
 */
export class CommunityPlays {
  private readonly db: Db;
  private readonly events: EventBus;
  private readonly rooms: RoomService;
  private readonly sessions: SessionService;
  private readonly users: UsersService;
  private readonly time: TimeSource;
  private readonly unsubscribe: (() => void)[];
  /** The day older plays were last pruned on. */
  private prunedDay = -1;

  constructor(deps: CommunityPlaysDeps) {
    this.db = deps.db;
    this.events = deps.events;
    this.rooms = deps.rooms;
    this.sessions = deps.sessions;
    this.users = deps.users;
    this.time = deps.time;
    this.unsubscribe = [
      this.events.on('session.started', ({ roomId }) => {
        const communityId = this.communityOfRoom(roomId, null);
        if (communityId) this.events.emit('community.played', { communityId });
      }),
      this.events.on('session.finished', (event) => this.finished(event)),
      this.events.on('tournament.started', (event) => this.tournament(event, 'started', null)),
      this.events.on('tournament.finished', (event) => this.tournament(event, 'finished', event.winnerId)),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
  }

  /** `day`'s plays in a community with when each happened, oldest first. */
  ofDay(communityId: string, day: number): DayPlay[] {
    return this.db
      .select({ play: communityPlays.play, at: communityPlays.at })
      .from(communityPlays)
      .where(and(eq(communityPlays.communityId, communityId), eq(communityPlays.day, day)))
      .orderBy(asc(communityPlays.at), asc(communityPlays.id))
      .all()
      .map((r) => ({ ...r.play, at: r.at }));
  }

  /** Games being played in the community's open rooms right now, oldest first. */
  live(communityId: string): LiveGame[] {
    return this.rooms
      .roomsIn(communityId)
      .flatMap((room) => this.sessions.summaries(room.id))
      .filter((s) => s.status === 'active')
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((s) => ({ mode: s.mode, clock: clockOf(s.config), userIds: s.seats.flatMap((seat) => (seat.user ? [seat.user.id] : [])) }));
  }

  /** Current display names of these users (those Rok knows). */
  names(userIds: Iterable<string>): Map<string, string> {
    const users = this.users.getMany([...new Set(userIds)]);
    return new Map([...users].map(([id, user]) => [id, user.name]));
  }

  /** A session's community: its server, else its room's DM channel; null for website rooms. */
  private communityOfRoom(roomId: string | null, guildId: string | null): string | null {
    if (guildId) return guildId;
    const room = roomId ? this.rooms.get(roomId) : undefined;
    return room && (room.guildId || room.channelId) ? communityOf(room) : null;
  }

  private finished(event: SessionFinishedEvent): void {
    if (event.result.kind === 'aborted') return;
    const communityId = this.communityOfRoom(event.roomId, event.guildId);
    if (!communityId) return;
    const winners = new Set(event.result.kind === 'win' ? event.result.winners : []);
    const ids = (won: boolean) => event.seats.flatMap((s) => (s.user && winners.has(s.team) === won ? [s.user.id] : []));
    this.record(communityId, `s:${event.sessionId}`, {
      kind: 'game',
      mode: event.mode,
      clock: clockOf(event.config),
      tournament: event.origin.kind === 'tournament',
      result: event.result.kind,
      winners: ids(true),
      others: ids(false),
      reason: event.result.reason,
      ...(event.gameIds.length === 1 ? { gameId: event.gameIds[0] } : {}),
    });
  }

  private tournament(event: TournamentEvent, what: 'started' | 'finished', winnerId: string | null): void {
    this.record(event.communityId, `t:${event.tournamentId}:${what}`, {
      kind: 'tournament',
      event: what,
      format: event.format,
      name: event.name,
      winnerId,
    });
  }

  /** Writes a play down once (by key) and tells the community's posts. */
  private record(communityId: string, key: string, play: CommunityPlay): void {
    const at = this.time.now();
    const day = dayNumberAt(at);
    if (day !== this.prunedDay) {
      this.db
        .delete(communityPlays)
        .where(lt(communityPlays.day, day - KEEP_DAYS + 1))
        .run();
      this.prunedDay = day;
    }
    const added = this.db.insert(communityPlays).values({ communityId, day, key, at, play }).onConflictDoNothing().run().changes;
    if (added > 0) this.events.emit('community.played', { communityId });
  }
}
