import {
  CHALLENGE_TTL_MS,
  type FriendRow,
  type FriendsView,
  type InviteView,
  MAX_OPEN_CHALLENGES,
  type ModeId,
  type ModeSetup,
  type PublicUser,
} from '@rok/shared';
import { UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import { newId } from '../../platform/ids';
import { hubTopic, type PresenceService } from '../../platform/presence';
import type { SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import type { GamesService } from '../games/service';
import type { SafetyService } from '../safety/service';
import type { UsersService } from '../users/service';

/** How many recent games the people you've played with come from. */
const PLAYED_WITH_GAMES = 200;
const PLAYED_WITH_PEOPLE = 60;

interface Invite {
  view: InviteView;
  timer: unknown;
}

export interface FriendsServiceDeps {
  events: EventBus;
  presence: PresenceService;
  sessions: SessionService;
  safety: SafetyService;
  users: UsersService;
  games: GamesService;
  time: TimeSource;
}

const gone = () => new UserError('NOT_FOUND', /*i18n*/ 'That challenge is no longer open.');

/**
 * Friends across servers and the website: who's online, and challenges that belong to no room. Discord friends
 * come from the page with every call and are never kept; the website shows people you've played with. Invites
 * live in memory and end like a room's challenges do (`LobbyService`).
 */
export class FriendsService {
  private readonly events: EventBus;
  private readonly presence: PresenceService;
  private readonly sessions: SessionService;
  private readonly safety: SafetyService;
  private readonly users: UsersService;
  private readonly games: GamesService;
  private readonly time: TimeSource;
  private readonly invites = new Map<string, Invite>();
  private readonly unsubscribe: (() => void)[];

  constructor(deps: FriendsServiceDeps) {
    this.events = deps.events;
    this.presence = deps.presence;
    this.sessions = deps.sessions;
    this.safety = deps.safety;
    this.users = deps.users;
    this.games = deps.games;
    this.time = deps.time;
    const involving = (ids: string[]) => (v: InviteView) => ids.includes(v.from.id) || ids.includes(v.to.id);
    this.unsubscribe = [
      this.events.on('player.presence', ({ userId, online }) => {
        if (!online) this.drop(involving([userId]));
      }),
      this.events.on('session.started', ({ userIds }) => this.drop(involving(userIds))),
      this.events.on('player.suspended', ({ userId }) => this.drop(involving([userId]))),
      this.events.on('player.blocked', ({ userId, blockedId }) => this.drop((v) => involving([userId])(v) && involving([blockedId])(v))),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
    for (const { timer } of this.invites.values()) this.time.clearTimeout(timer);
    this.invites.clear();
  }

  /** Whose list `ids` (Discord friends) or null (people `userId` played with) is, without anyone kept apart by a block. */
  circle(userId: string, ids: readonly string[] | null): PublicUser[] {
    const apart = this.safety.apartFrom(userId);
    const wanted = ids ?? this.games.recentOpponents(userId, PLAYED_WITH_GAMES).slice(0, PLAYED_WITH_PEOPLE);
    const users = this.users.getMany(wanted.filter((id) => id !== userId && !apart.has(id)));
    return wanted.flatMap((id) => users.get(id) ?? []);
  }

  /** What `circle` is up to, for `userId`. Blocks are checked again each time: they also end a list already open. */
  view(userId: string, circle: readonly PublicUser[]): FriendsView {
    const apart = this.safety.apartFrom(userId);
    const people = circle.filter((u) => !apart.has(u.id));
    const prefs = this.users.prefsOfMany(people.map((u) => u.id));
    const suspended = this.safety.suspendedIds();
    const rows = people.map((user): FriendRow => {
      const { hideOnline = false, noInvites = false } = prefs.get(user.id) ?? {};
      if (hideOnline || !this.presence.isOnline(user.id)) return { user, status: { kind: 'offline' }, canChallenge: false };
      const game = this.sessions.playing(user.id);
      if (game) return { user, status: { kind: 'playing', mode: game.mode as ModeId, sessionId: game.sessionId }, canChallenge: false };
      return { user, status: { kind: 'online' }, canChallenge: !noInvites && !suspended.has(user.id) };
    });
    // Whoever you can play right now first.
    const order = { online: 0, playing: 1, offline: 2 };
    rows.sort((a, b) => order[a.status.kind] - order[b.status.kind] || a.user.name.localeCompare(b.user.name));
    return { rows, online: rows.filter((r) => r.status.kind !== 'offline').length };
  }

  // ---------- challenges without a room ----------

  invite(from: PublicUser, toId: string, input: ModeSetup): InviteView {
    this.sessions.assertAcceptingGames();
    this.safety.assertMayPlayStrangers(from.id);
    if (toId === from.id) throw new UserError('BAD_REQUEST', /*i18n*/ "You can't challenge yourself");
    const to = this.users.get(toId);
    if (!to) throw new UserError('NOT_FOUND', /*i18n*/ 'User not found');
    const prefs = this.users.prefs(toId);
    // One answer for "blocked you", "takes no challenges", "hides being online" and "suspended": the reason is theirs to keep.
    const closed = prefs.noInvites || prefs.hideOnline || this.safety.suspension(toId) !== null;
    if (closed || this.safety.apartFrom(from.id).has(toId) || !this.presence.isOnline(toId)) {
      throw new UserError('CONFLICT', /*i18n*/ "{name} can't be challenged right now.", { name: to.name });
    }
    const { mode, config } = this.sessions.parseSetup(input.mode, input.config);
    if (mode.seats(config).length !== 2) {
      throw new UserError('BAD_REQUEST', /*i18n*/ 'Challenges are for 1v1 games. Open a table instead.');
    }
    if (this.sessions.playingNow(from.id)) throw new UserError('CONFLICT', /*i18n*/ 'Finish your game first.');
    if (this.sessions.playingNow(toId)) throw new UserError('CONFLICT', /*i18n*/ '{name} is in a game right now.', { name: to.name });
    const mine = [...this.invites.values()].filter((i) => i.view.from.id === from.id);
    if (mine.some((i) => i.view.to.id === toId)) {
      throw new UserError('CONFLICT', /*i18n*/ 'You already challenged {name}.', { name: to.name });
    }
    if (mine.length >= MAX_OPEN_CHALLENGES) {
      throw new UserError('CONFLICT', /*i18n*/ 'You can have {max} open challenges at a time. Cancel one first.', {
        max: MAX_OPEN_CHALLENGES,
      });
    }
    const now = this.time.now();
    // `config` is the mode's own parse of input.config, so it still matches input.mode.
    const setup = { mode: input.mode, config } as ModeSetup;
    const view: InviteView = { id: newId(), from, to, setup, createdAt: now, expiresAt: now + CHALLENGE_TTL_MS };
    const timer = this.time.setTimeout(() => this.drop((v) => v.id === view.id), CHALLENGE_TTL_MS);
    this.invites.set(view.id, { view, timer });
    this.tell(view);
    return view;
  }

  accept(user: PublicUser, id: string): { sessionId: string } {
    const invite = this.invites.get(id)?.view;
    if (invite?.to.id !== user.id) throw gone();
    if (this.sessions.playingNow(user.id)) throw new UserError('CONFLICT', /*i18n*/ 'Finish your game first.');
    if (this.sessions.playingNow(invite.from.id)) {
      throw new UserError('CONFLICT', /*i18n*/ '{name} is in a game right now.', { name: invite.from.name });
    }
    const sessionId = this.sessions.startMatch({
      mode: invite.setup.mode,
      config: invite.setup.config,
      players: [invite.from, user],
      roomId: null,
      guildId: null,
      origin: { kind: 'challenge', challengeId: id },
    });
    return { sessionId };
  }

  /** The one challenged says no, or the challenger takes it back. */
  close(user: PublicUser, id: string): void {
    const invite = this.invites.get(id)?.view;
    if (!invite || (invite.to.id !== user.id && invite.from.id !== user.id)) throw gone();
    this.drop((v) => v.id === id);
  }

  /** Challenges to and from `userId`, oldest first. */
  invitesOf(userId: string): InviteView[] {
    return [...this.invites.values()].map((i) => i.view).filter((v) => v.from.id === userId || v.to.id === userId);
  }

  private drop(match: (v: InviteView) => boolean): void {
    for (const [id, { view, timer }] of this.invites) {
      if (!match(view)) continue;
      this.time.clearTimeout(timer);
      this.invites.delete(id);
      this.tell(view);
    }
  }

  private tell({ from, to }: InviteView): void {
    this.events.notify(hubTopic(from.id));
    this.events.notify(hubTopic(to.id));
  }
}
