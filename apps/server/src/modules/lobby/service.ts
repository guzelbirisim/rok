import {
  CHALLENGE_TTL_MS,
  type ChallengeView,
  LOBBY_LIST_MAX,
  type LobbySection,
  MAX_OPEN_CHALLENGES,
  type ModeSetup,
  type PeopleInput,
  type PeoplePage,
  type PersonNote,
  type PersonRow,
  type PersonStatus,
  type PublicUser,
  type SessionSummary,
} from '@rok/shared';
import { UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import { newId } from '../../platform/ids';
import { metrics } from '../../platform/metrics';
import type { BuiltSection, Room, RoomService } from '../../platform/rooms';
import type { SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import type { SafetyService } from '../safety/service';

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
  safety: SafetyService;
  time: TimeSource;
}

/** The room's people as of one room version, shared by every people feed of the room. */
interface PeopleBase {
  version: number;
  /** Everyone in the room, in the order they came in. */
  members: PublicUser[];
  status: Map<string, PersonStatus>;
  /** Games and tables each person sits at, and challenges to and from them (for the viewer's pins). */
  sessionsOf: Map<string, SessionSummary[]>;
  challengesOf: Map<string, ChallengeView[]>;
  counts: { free: number; playing: number; all: number };
}

const gone = () => new UserError('NOT_FOUND', /*i18n*/ 'That challenge is no longer open.');
const expired = () => new UserError('NOT_FOUND', /*i18n*/ 'This challenge expired.');
const busy = (user: PublicUser) => new UserError('CONFLICT', /*i18n*/ '{name} is in a game right now.', { name: user.name });
/** One blocked the other; who it was stays theirs to know. */
const apart = (user: PublicUser) => new UserError('CONFLICT', /*i18n*/ "{name} can't be challenged right now.", { name: user.name });
const finishFirst = () => new UserError('CONFLICT', /*i18n*/ 'Finish your game first.');

const FREE: PersonStatus = { kind: 'free' };

/** Adds `value` to the list kept under `key`. */
function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * Challenges (in memory, per room), the room's 'lobby' section (open challenges, tables waiting for players,
 * games being played) and the room's people. A challenge ends when it expires (CHALLENGE_TTL_MS), when its
 * room closes, when the challenger (or the one challenged) goes offline, and when either of them starts a
 * game: accepting must never pull anyone out of a game they're playing.
 */
export class LobbyService {
  private readonly rooms: RoomService;
  private readonly sessions: SessionService;
  private readonly safety: SafetyService;
  private readonly time: TimeSource;
  private readonly challenges = new Map<string, Challenge>();
  /** Ids that expired recently, so a late accept hears "expired" rather than "no longer open". */
  private readonly expiredIds = new Set<string>();
  private readonly people = new Map<string, PeopleBase>();
  private readonly unsubscribe: (() => void)[];

  constructor(deps: LobbyServiceDeps) {
    this.rooms = deps.rooms;
    this.sessions = deps.sessions;
    this.safety = deps.safety;
    this.time = deps.time;
    this.rooms.provideSection('lobby', (room) => this.section(room.id));
    const involving = (userIds: string[]) => (c: Challenge) =>
      userIds.includes(c.view.from.id) || (c.view.to !== null && userIds.includes(c.view.to.id));
    this.unsubscribe = [
      deps.events.on('room.closed', ({ roomId }) => {
        this.people.delete(roomId);
        this.drop((c) => c.roomId === roomId);
      }),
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
      if (this.safety.apartFrom(user.id).has(to)) throw apart(target);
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
    if (this.safety.apartFrom(user.id).has(from.id)) throw apart(from);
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

  /**
   * The room's lobby as everyone sees it (capped lists, LOBBY_LIST_MAX), plus each viewer's copy with what
   * involves them: their challenges either way, their table and their games, listed or not.
   */
  section(roomId: string): BuiltSection<'lobby'> {
    const all = [...this.challenges.values()].filter((c) => c.roomId === roomId).map((c) => c.view);
    const open = all.filter((c) => c.to === null);
    const sessions = this.sessions.summaries(roomId);
    const tables = sessions.filter((s) => s.status === 'waiting');
    const live = sessions.filter((s) => s.status === 'active');
    const shared: LobbySection = {
      challenges: open.slice(-LOBBY_LIST_MAX.openChallenges),
      tables: tables.slice(0, LOBBY_LIST_MAX.tables),
      live: live.slice(-LOBBY_LIST_MAX.live).reverse(),
      counts: { openChallenges: open.length, tables: tables.length, live: live.length },
    };
    const challengesOf = new Map<string, ChallengeView[]>();
    for (const c of all) {
      push(challengesOf, c.from.id, c);
      if (c.to) push(challengesOf, c.to.id, c);
    }
    const sessionsOf = new Map<string, SessionSummary[]>();
    for (const s of sessions) for (const seat of s.seats) if (seat.user) push(sessionsOf, seat.user.id, s);
    return {
      shared,
      forViewer: (userId) => {
        const mine = challengesOf.get(userId);
        const seated = sessionsOf.get(userId);
        if (!mine && !seated) return shared;
        const challenges = mine
          ? [...new Set([...shared.challenges, ...mine])].sort((a, b) => a.createdAt - b.createdAt)
          : shared.challenges;
        const myLive = seated?.filter((s) => s.status === 'active') ?? [];
        const myTables = seated?.filter((s) => s.status === 'waiting') ?? [];
        return {
          challenges,
          tables: myTables.length ? [...new Set([...myTables, ...shared.tables])] : shared.tables,
          live: myLive.length ? [...new Set([...myLive, ...shared.live])] : shared.live,
          counts: shared.counts,
        };
      },
    };
  }

  /**
   * One window of the room's people for `viewer`: pinned first (challenges and games with you, then people
   * you played recently), then everyone else matching `filter` and `query` in the order they came in. Pins
   * ignore `filter` (they matter whatever you show) but follow `query`, so a search only finds what you typed.
   */
  peoplePage(roomId: string, viewer: PublicUser, input: PeopleInput, recent: ReadonlySet<string>): PeoplePage {
    const base = this.peopleBase(roomId);
    const query = input.query.toLocaleLowerCase();
    const named = (m: PublicUser) => !query || m.name.toLocaleLowerCase().includes(query);
    const pinnedNotes = new Map<string, PersonNote>();
    for (const c of base.challengesOf.get(viewer.id) ?? []) {
      if (c.to?.id === viewer.id) pinnedNotes.set(c.from.id, 'challengedYou');
      else if (c.to && !pinnedNotes.has(c.to.id)) pinnedNotes.set(c.to.id, 'challengedByYou');
    }
    for (const s of base.sessionsOf.get(viewer.id) ?? []) {
      for (const seat of s.seats)
        if (seat.user && seat.user.id !== viewer.id && !pinnedNotes.has(seat.user.id)) pinnedNotes.set(seat.user.id, 'withYou');
    }
    const row = (user: PublicUser, note: PersonNote | null): PersonRow => ({ user, status: base.status.get(user.id) ?? FREE, note });
    const pinned: PersonRow[] = [];
    const recentHere: PublicUser[] = [];
    for (const m of base.members) {
      if (m.id === viewer.id || !named(m)) continue;
      const note = pinnedNotes.get(m.id);
      if (note) pinned.push(row(m, note));
      else if (recent.has(m.id)) recentHere.push(m);
    }
    const order: PersonNote[] = ['challengedYou', 'withYou', 'challengedByYou'];
    pinned.sort((a, b) => order.indexOf(a.note ?? 'recent') - order.indexOf(b.note ?? 'recent'));
    // Recent opponents who are here, in how recently you played them.
    const recentOrder = [...recent];
    recentHere.sort((a, b) => recentOrder.indexOf(a.id) - recentOrder.indexOf(b.id));
    for (const m of recentHere.slice(0, 5)) pinned.push(row(m, 'recent'));
    const pinnedIds = new Set(pinned.map((p) => p.user.id));

    const fits = (m: PublicUser) => {
      if (m.id === viewer.id || pinnedIds.has(m.id)) return false;
      const status = base.status.get(m.id) ?? FREE;
      if (input.filter === 'free' && status.kind !== 'free') return false;
      if (input.filter === 'playing' && status.kind === 'free') return false;
      return named(m);
    };
    const rows: PersonRow[] = [];
    let matching = 0;
    for (const m of base.members) {
      if (!fits(m)) continue;
      matching++;
      if (rows.length < input.limit) rows.push(row(m, null));
    }
    const viewerFree = (base.status.get(viewer.id) ?? FREE).kind === 'free';
    const here = base.members.some((m) => m.id === viewer.id);
    const counts = here
      ? { free: base.counts.free - (viewerFree ? 1 : 0), playing: base.counts.playing - (viewerFree ? 0 : 1), all: base.counts.all - 1 }
      : base.counts;
    return { pinned, rows, matching, counts };
  }

  /** Statuses and indexes of the room's people, worked out once per room version for every feed. */
  private peopleBase(roomId: string): PeopleBase {
    const version = this.rooms.version(roomId);
    const cached = this.people.get(roomId);
    if (cached?.version === version) return cached;
    const done = metrics.feedBuild('people');
    const members = this.rooms.members(roomId);
    const sessions = this.sessions.summaries(roomId);
    const status = new Map<string, PersonStatus>();
    const sessionsOf = new Map<string, SessionSummary[]>();
    // Playing beats sitting at a table.
    for (const s of sessions) {
      for (const seat of s.seats) {
        if (!seat.user) continue;
        push(sessionsOf, seat.user.id, s);
        if (s.status === 'active') status.set(seat.user.id, { kind: 'playing', mode: s.mode });
        else if (!status.has(seat.user.id)) status.set(seat.user.id, { kind: 'table', mode: s.mode });
      }
    }
    const challengesOf = new Map<string, ChallengeView[]>();
    for (const c of this.challenges.values()) {
      if (c.roomId !== roomId) continue;
      push(challengesOf, c.view.from.id, c.view);
      if (c.view.to) push(challengesOf, c.view.to.id, c.view);
    }
    const seated = members.filter((m) => status.has(m.id)).length;
    const base: PeopleBase = {
      version,
      members,
      status,
      sessionsOf,
      challengesOf,
      counts: { free: members.length - seated, playing: seated, all: members.length },
    };
    this.people.set(roomId, base);
    done();
    return base;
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
