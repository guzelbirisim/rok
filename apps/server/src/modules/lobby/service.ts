import { CHALLENGE_TTL_MS, type ChallengeView, type LobbySection, MAX_OPEN_CHALLENGES, type ModeSetup, type PublicUser } from '@rok/shared';
import { UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import { newId } from '../../platform/ids';
import type { Room, RoomService } from '../../platform/rooms';
import type { SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';

interface Challenge {
  view: ChallengeView;
  roomId: string;
  guildId: string | null;
  /** Expiry timer (TimeSource handle). */
  timer: unknown;
}

export interface LobbyServiceDeps {
  rooms: RoomService;
  events: EventBus;
  sessions: SessionService;
  time: TimeSource;
}

const gone = () => new UserError('NOT_FOUND', /*i18n*/ 'That challenge is no longer open.');
const expired = () => new UserError('NOT_FOUND', /*i18n*/ 'This challenge expired.');
const busy = (user: PublicUser) => new UserError('CONFLICT', /*i18n*/ '{name} is in a game right now.', { name: user.name });
const finishFirst = () => new UserError('CONFLICT', /*i18n*/ 'Finish your game first.');

/**
 * Challenges (in memory, per room) and the room's 'lobby' section: open challenges, tables
 * waiting for players and games being played. A challenge ends when it expires (CHALLENGE_TTL_MS),
 * when its room closes, when the challenger (or the one challenged) goes offline, and when either
 * of them starts a game: accepting must never pull anyone out of a game they're playing.
 */
export class LobbyService {
  private readonly rooms: RoomService;
  private readonly sessions: SessionService;
  private readonly time: TimeSource;
  private readonly challenges = new Map<string, Challenge>();
  /** Ids that expired recently, so a late accept hears "expired" rather than "no longer open". */
  private readonly expiredIds = new Set<string>();
  private readonly unsubscribe: (() => void)[];

  constructor(deps: LobbyServiceDeps) {
    this.rooms = deps.rooms;
    this.sessions = deps.sessions;
    this.time = deps.time;
    this.rooms.provideSection('lobby', (room) => this.section(room.id));
    const involving = (userIds: string[]) => (c: Challenge) =>
      userIds.includes(c.view.from.id) || (c.view.to !== null && userIds.includes(c.view.to.id));
    this.unsubscribe = [
      deps.events.on('room.closed', ({ roomId }) => this.drop((c) => c.roomId === roomId)),
      deps.events.on('user.presence', ({ userId, online }) => {
        if (!online) this.drop(involving([userId]));
      }),
      deps.events.on('session.started', ({ userIds }) => this.drop(involving(userIds))),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
    for (const c of this.challenges.values()) this.time.clearTimeout(c.timer);
    this.challenges.clear();
  }

  /** Challenge one room member (`to`) or anyone in the room (`to: null`) to a 1v1 game. */
  challenge(user: PublicUser, room: Room, to: string | null, input: ModeSetup): ChallengeView {
    this.sessions.assertAcceptingGames();
    let target: PublicUser | null = null;
    if (to !== null) {
      if (to === user.id) throw new UserError('BAD_REQUEST', /*i18n*/ "You can't challenge yourself");
      target = this.rooms.members(room.id).find((m) => m.id === to) ?? null;
      if (!target) throw new UserError('NOT_FOUND', /*i18n*/ "They're not in this room anymore");
    }
    const { mode, config } = this.sessions.parseSetup(input.mode, input.config);
    if (mode.seats(config).length !== 2) {
      throw new UserError('BAD_REQUEST', /*i18n*/ 'Challenges are for 1v1 games. Open a table instead.');
    }
    if (this.sessions.playingNow(user.id)) throw finishFirst();
    if (target && this.sessions.playingNow(target.id)) throw busy(target);
    const open = [...this.challenges.values()].filter((c) => c.view.from.id === user.id).length;
    if (open >= MAX_OPEN_CHALLENGES) {
      throw new UserError('CONFLICT', /*i18n*/ 'You can have {max} open challenges at a time. Cancel one first.', {
        max: MAX_OPEN_CHALLENGES,
      });
    }
    // `config` is the mode's own parse of input.config, so it still matches input.mode.
    const setup = { mode: input.mode, config } as ModeSetup;
    const now = this.time.now();
    const view: ChallengeView = { id: newId(), from: user, to: target, setup, createdAt: now, expiresAt: now + CHALLENGE_TTL_MS };
    const timer = this.time.setTimeout(() => this.expire(view.id), CHALLENGE_TTL_MS);
    this.challenges.set(view.id, { view, roomId: room.id, guildId: room.guildId, timer });
    this.rooms.changed(room.id);
    return view;
  }

  /** Starts the game. Direct challenges: only the one challenged. Open ones: anyone else in the room. */
  accept(user: PublicUser, id: string): { sessionId: string } {
    const c = this.challenges.get(id);
    if (!c) throw this.expiredIds.has(id) ? expired() : gone();
    const { from, to, setup } = c.view;
    if (from.id === user.id) throw new UserError('BAD_REQUEST', /*i18n*/ "You can't accept your own challenge");
    if (to && to.id !== user.id) throw new UserError('FORBIDDEN', /*i18n*/ 'This challenge is for someone else');
    if (!this.rooms.isMember(c.roomId, user.id)) throw new UserError('FORBIDDEN', /*i18n*/ 'Join the room first');
    // A busy event loop can run this before the expiry timer.
    if (this.time.now() >= c.view.expiresAt) {
      this.expire(id);
      throw expired();
    }
    if (!this.rooms.isMember(c.roomId, from.id)) {
      throw new UserError('CONFLICT', /*i18n*/ "{name} isn't in the room right now.", { name: from.name });
    }
    // Starting a game never touches one being played: the challenger's challenges end when they
    // start playing (session.started), and the one accepting finishes their game first.
    if (this.sessions.playingNow(from.id)) throw busy(from);
    if (this.sessions.playingNow(user.id)) throw finishFirst();
    const sessionId = this.sessions.startMatch({
      mode: setup.mode,
      config: setup.config,
      players: [from, user],
      roomId: c.roomId,
      guildId: c.guildId,
      origin: { kind: 'challenge', challengeId: id },
    });
    // The start already dropped it through session.started; this keeps accept self-contained.
    this.remove(id);
    return { sessionId };
  }

  /** The one challenged says no. */
  decline(user: PublicUser, id: string): void {
    const c = this.challenges.get(id);
    if (!c) throw gone();
    if (!c.view.to) throw new UserError('BAD_REQUEST', /*i18n*/ "Open challenges can't be declined, just leave them");
    if (c.view.to.id !== user.id) throw new UserError('FORBIDDEN', /*i18n*/ 'This challenge is for someone else');
    this.remove(id);
  }

  /** The challenger takes it back. */
  cancel(user: PublicUser, id: string): void {
    const c = this.challenges.get(id);
    if (!c) throw gone();
    if (c.view.from.id !== user.id) throw new UserError('FORBIDDEN', /*i18n*/ "You can't cancel someone else's challenge");
    this.remove(id);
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

  private expire(id: string): void {
    this.remove(id);
    this.expiredIds.add(id);
    // Long enough for any toast still on screen; after that the id is simply unknown.
    this.time.setTimeout(() => this.expiredIds.delete(id), CHALLENGE_TTL_MS);
  }

  private remove(id: string): void {
    this.drop((c) => c.view.id === id);
  }

  private drop(match: (c: Challenge) => boolean): void {
    const rooms = new Set<string>();
    for (const [id, c] of this.challenges) {
      if (!match(c)) continue;
      this.time.clearTimeout(c.timer);
      this.challenges.delete(id);
      rooms.add(c.roomId);
    }
    for (const roomId of rooms) this.rooms.changed(roomId);
  }
}
