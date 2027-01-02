import type { HubView } from '@rok/shared';
import type { EventBus } from '../../platform/events';
import { hubTopic, type PresenceService } from '../../platform/presence';
import type { SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import type { FriendsService } from '../friends/service';
import type { MatchmakingService } from '../matchmaking/service';
import type { SafetyService } from '../safety/service';
import type { TournamentService } from '../tournaments/service';

export interface HubServiceDeps {
  events: EventBus;
  presence: PresenceService;
  sessions: SessionService;
  matchmaking: MatchmakingService;
  friends: FriendsService;
  safety: SafetyService;
  tournaments: TournamentService;
  time: TimeSource;
}

/** Puts one player's `HubView` together from the services that own each part. */
export class HubService {
  private readonly deps: HubServiceDeps;
  private readonly unsubscribe: (() => void)[];

  constructor(deps: HubServiceDeps) {
    this.deps = deps;
    const { events } = deps;
    this.unsubscribe = [
      events.on('session.started', ({ userIds }) => {
        for (const id of userIds) events.notify(hubTopic(id));
      }),
      events.on('session.left', ({ userId }) => events.notify(hubTopic(userId))),
      events.on('session.finished', ({ seats }) => {
        for (const { user } of seats) if (user) events.notify(hubTopic(user.id));
      }),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
  }

  view(userId: string): HubView {
    const { presence, sessions, matchmaking, friends, safety, tournaments, time } = this.deps;
    return {
      online: presence.online,
      sessionId: sessions.playing(userId)?.sessionId ?? null,
      search: matchmaking.view(userId),
      matchmakingOn: safety.matchmakingOn,
      searchPausedUntil: matchmaking.pausedUntil(userId),
      suspension: safety.suspension(userId),
      warning: safety.warning(userId),
      invites: friends.invitesOf(userId),
      arena: tournaments.openArena(userId),
      maintainer: safety.isMaintainer(userId),
      serverNow: time.now(),
    };
  }
}
