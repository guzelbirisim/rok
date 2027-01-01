import { OPEN_COMMUNITY } from '@rok/shared';
import { and, asc, eq, lt } from 'drizzle-orm';
import type { Db } from '../../db/client';
import type { EventBus } from '../../platform/events';
import { communityOf, type RoomService } from '../../platform/rooms';
import type { SessionFinishedEvent } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import { dayNumberAt } from '../daily/schedule';
import type { UsersService } from '../users/service';
import { type CommunityPlay, communityPlays } from './schema';

/** Days of plays kept: today, yesterday (for the daily report) and the day before (late launches). */
const KEEP_DAYS = 3;

export interface CommunityPlaysDeps {
  db: Db;
  events: EventBus;
  rooms: RoomService;
  users: UsersService;
  time: TimeSource;
}

/**
 * What each Discord community (server, else DM or group DM channel) plays: finished games and
 * tournaments are written down for a few days, for the daily report. Only user ids are kept; names are
 * looked up when a post is written. Website-only rooms belong to no Discord community and are skipped.
 */
export class CommunityPlays {
  private readonly db: Db;
  private readonly events: EventBus;
  private readonly rooms: RoomService;
  private readonly users: UsersService;
  private readonly time: TimeSource;
  private readonly unsubscribe: (() => void)[];
  /** The day older plays were last pruned on. */
  private prunedDay = -1;

  constructor(deps: CommunityPlaysDeps) {
    this.db = deps.db;
    this.events = deps.events;
    this.rooms = deps.rooms;
    this.users = deps.users;
    this.time = deps.time;
    this.unsubscribe = [
      this.events.on('session.finished', (event) => this.finished(event)),
      this.events.on('tournament.finished', (event) => {
        // The Open Arena belongs to no community, so no community's report tells about it.
        if (event.communityId === OPEN_COMMUNITY) return;
        this.record(event.communityId, `t:${event.tournamentId}:finished`, {
          kind: 'tournament',
          event: 'finished',
          format: event.format,
          name: event.name,
          winnerId: event.winnerId,
        });
      }),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
  }

  /** `day`'s plays in a community, oldest first. */
  ofDay(communityId: string, day: number): CommunityPlay[] {
    return this.db
      .select({ play: communityPlays.play })
      .from(communityPlays)
      .where(and(eq(communityPlays.communityId, communityId), eq(communityPlays.day, day)))
      .orderBy(asc(communityPlays.at), asc(communityPlays.id))
      .all()
      .map((r) => r.play);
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
      result: event.result.kind,
      winners: ids(true),
      others: ids(false),
    });
  }

  /** Writes a play down once (by key). */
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
    this.db.insert(communityPlays).values({ communityId, day, key, at, play }).onConflictDoNothing().run();
  }
}
