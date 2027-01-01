import {
  type CreateTournamentInput,
  DEFAULT_LOCALE,
  type Locale,
  OPEN_ARENA,
  OPEN_COMMUNITY,
  PAIRINGS_WINDOW,
  type PairingResult,
  type PairingView,
  type PublicUser,
  type SessionResult,
  STANDINGS_WINDOW,
  type StandingRow,
  SUMMARY_PLAYERS_PREVIEW,
  type TournamentFormat,
  type TournamentMyGame,
  type TournamentPage,
  type TournamentSummary,
  type TournamentView,
  type TournamentYou,
} from '@rok/shared';
import { and, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { i18nFor, UserError } from '../../i18n';
import { captureError } from '../../platform/errors';
import type { EventBus } from '../../platform/events';
import { newId } from '../../platform/ids';
import { metrics } from '../../platform/metrics';
import { HUB_TOPIC, type PresenceService } from '../../platform/presence';
import { type BuiltSection, communityOf, type Room, type RoomService } from '../../platform/rooms';
import { IDLE_REASON, RECONNECT_GRACE_MS, type SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import type { SafetyService } from '../safety/service';
import { type ArenaCandidate, arenaStandings, gamesByPlayer, history, pairArena } from './arena';
import { roundCount, roundRobinSchedule, roundRobinStandings, type ScheduledGame } from './roundRobin';
import { tournamentPairings, tournamentPlayers, tournaments } from './schema';
import type { Game } from './scoring';

declare module '../../platform/events' {
  interface AppEvents {
    /** A tournament began (by its host, or an arena at its start time). */
    'tournament.started': TournamentEvent;
    /** A tournament is over; `winnerId` is first in the standings, null when no game counted. */
    'tournament.finished': TournamentEvent & { winnerId: string | null };
  }
}

export interface TournamentEvent {
  tournamentId: string;
  communityId: string;
  format: TournamentFormat;
  name: string;
}

export const tournamentTopic = (id: string) => `tournament:${id}`;

/** A free arena player waits this long after a game before the next pairing, to see how it ended. */
export const PAIR_COOLDOWN_MS = 5_000;
/** Finished tournaments stay listed in their community this long. */
const RECENT_MS = 6 * 60 * 60_000;
const RECENT_LIMIT = 5;
/** An Open Arena player busy with a game elsewhere is looked at again this soon. */
const BUSY_RECHECK_MS = 10_000;
/**
 * In the Open Arena each side has this long for its first move; then the game is called off and whoever was to move
 * is paused. Clocks only start after both first moves, and a page left open counts as being there. The Open Arena card
 * tells players the number.
 */
export const FIRST_MOVE_MS = 30_000;
/** An opponent who calls the game off after waiting this long for a first move says the same. */
export const FIRST_MOVE_PATIENCE_MS = 10_000;
/** Hosts the Open Arena; not a player, so it has no profile. */
const ROK: PublicUser = { id: 'rok', name: 'Rok', avatarUrl: '/favicon.png' };
/** Tournaments whose shared view parts are kept at once. */
const MAX_BASES = 50;

type TournamentRow = typeof tournaments.$inferSelect;
type PlayerRow = typeof tournamentPlayers.$inferSelect;
type PairingRow = typeof tournamentPairings.$inferSelect;

interface Loaded {
  t: TournamentRow;
  /** Seed order. */
  players: PlayerRow[];
  /** Creation order. */
  pairings: PairingRow[];
}

/** A tournament's views without the viewer: computed once per change, sliced for each watcher. */
interface Base {
  t: TournamentRow;
  loaded: Loaded;
  userOf: (userId: string) => PublicUser;
  playerOf: Map<string, PlayerRow>;
  /** Session each player is playing right now. */
  playing: Map<string, string>;
  /** Every row, in rank order. */
  standings: StandingRow[];
  /** Each player's index in `standings`. */
  rankIndex: Map<string, number>;
  activeCount: number;
  /** Newest first. */
  pairings: PairingView[];
}

/** A community's listed tournaments, who plays in each, and a key that changes when either does. */
interface Listed {
  list: TournamentSummary[];
  joined: Map<string, Set<string>>;
  key: string;
  expiresAt: number;
  timer: unknown;
}

export interface TournamentServiceDeps {
  db: Db;
  events: EventBus;
  rooms: RoomService;
  sessions: SessionService;
  /** Who has Rok open at all: the Open Arena's players may be in no room. */
  presence: PresenceService;
  safety: SafetyService;
  time: TimeSource;
  random: () => number;
}

const isOpenArena = (t: Pick<TournamentRow, 'communityId'>) => t.communityId === OPEN_COMMUNITY;

const notFound = () => new UserError('NOT_FOUND', /*i18n*/ 'Tournament not found');
const notIn = () => new UserError('BAD_REQUEST', /*i18n*/ "You're not in this tournament");

/** Where a tournament is listed and who may join; see the `communityId` column. */
function communityOfTournament(t: Pick<TournamentRow, 'communityId' | 'guildId' | 'roomId'>): string {
  return t.communityId ?? communityOf({ id: t.roomId, guildId: t.guildId, channelId: null });
}

/** `communityOfTournament` in SQL. */
const tournamentCommunity = sql<string>`coalesce(${tournaments.communityId}, ${tournaments.guildId}, ${tournaments.roomId})`;

const asGame = (p: PairingRow): Game => ({ white: p.whiteId, black: p.blackId, result: p.result });
const isOpen = (p: PairingRow) => p.result === null;

function pairingResultOf(result: SessionResult): PairingResult {
  if (result.kind === 'aborted') return 'aborted';
  if (result.kind === 'draw') return 'draw';
  return result.winners.includes('white') ? 'white' : 'black';
}

/** The board result for a tournament decision. A double forfeit has no winner and no game to replay, so it ends the board aborted. */
function sessionResultOf(result: PairingResult): SessionResult {
  if (result === 'white' || result === 'black') return { kind: 'win', winners: [result], reason: 'forfeit' };
  if (result === 'draw') return { kind: 'draw', winners: [], reason: 'forfeit' };
  return { kind: 'aborted', winners: [], reason: 'double_forfeit' };
}

/**
 * Arena games still running when the arena ends get about as long as two full clocks; after that
 * the tournament ends them (see `forceResolve`), so two players who both walked away can't hold
 * the final standings hostage.
 */
function finishDeadline(t: TournamentRow): number {
  return (t.endsAt ?? 0) + 2 * t.timeControl.initialMs + 80 * t.timeControl.incrementMs + 60_000;
}

/**
 * Arenas and round robins. Their games are ordinary sessions (origin 'tournament'); results come
 * in through 'session.finished', keyed by session id, and a pairing's result is written once.
 * Everything lives in the database; the only in-memory state is one timer per tournament.
 *
 * Round robin "force next round" and the arena's end-of-time safety net end unfinished games the
 * same way: a player who doesn't have the game open loses, two players who are both there draw,
 * and if neither is there both lose.
 */
export class TournamentService {
  private readonly db: Db;
  private readonly events: EventBus;
  private readonly rooms: RoomService;
  private readonly sessions: SessionService;
  private readonly presence: PresenceService;
  private readonly safety: SafetyService;
  private readonly time: TimeSource;
  private readonly random: () => number;
  private readonly timers = new Map<string, unknown>();
  /** Sessions being ended by the tournament right now; their 'session.finished' is recorded by `settle`. */
  private readonly adjudicating = new Set<string>();
  /** Open Arena games known to have both first moves, so `awaitsFirstMove` needn't look again. */
  private readonly begun = new Set<string>();
  /** Per community: the listed summaries, until when they hold, and the timer that ages them out. */
  private readonly summaryCache = new Map<string, Listed>();
  /** What views of each watched tournament share, until it changes. */
  private readonly bases = new Map<string, Base>();
  private readonly unsubscribe: (() => void)[];
  /** When this process started: games settled by who has them open wait for players to reconnect first. */
  private readonly bootedAt: number;

  constructor(deps: TournamentServiceDeps) {
    this.db = deps.db;
    this.events = deps.events;
    this.rooms = deps.rooms;
    this.sessions = deps.sessions;
    this.presence = deps.presence;
    this.safety = deps.safety;
    this.time = deps.time;
    this.random = deps.random;
    this.bootedAt = deps.time.now();
    this.rooms.provideSection('tournaments', (room) => this.section(communityOf(room)));
    this.unsubscribe = [
      this.events.on('session.finished', (event) => {
        if (event.origin.kind === 'tournament') this.sessionEnded(event.sessionId, event.result);
      }),
      // A community's list stays cached while any room of it is open.
      this.events.on('room.closed', () => {
        for (const community of [...this.summaryCache.keys()])
          if (this.rooms.roomsIn(community).length === 0) this.evictSummaries(community);
      }),
      this.events.on('user.presence', ({ userId, online }) => {
        if (online) for (const id of this.runningArenasOf(userId)) this.advance(id);
      }),
      this.events.on('player.presence', ({ userId, online }) => {
        if (online) for (const id of this.runningArenasOf(userId)) this.advance(id);
      }),
      this.events.on('player.suspended', ({ userId }) => {
        for (const t of this.summaries(OPEN_COMMUNITY, userId)) {
          if (!t.joined || t.status === 'finished') continue;
          this.updatePlayer(t.id, userId, { withdrawn: true, paused: false });
          this.changed(this.loadOrThrow(t.id).t);
        }
      }),
      // Arenas whose start time came during a drain start once it ends.
      this.events.on('server.drain', ({ draining }) => {
        if (draining) return;
        const waiting = this.db
          .select({ id: tournaments.id })
          .from(tournaments)
          .where(and(eq(tournaments.status, 'waiting'), eq(tournaments.format, 'arena')))
          .all();
        for (const { id } of waiting) this.advance(id);
      }),
    ];
    this.resume();
  }

  stop(): void {
    for (const handle of this.timers.values()) this.time.clearTimeout(handle);
    this.timers.clear();
    for (const community of [...this.summaryCache.keys()]) this.evictSummaries(community);
    for (const off of this.unsubscribe) off();
  }

  // ---------- commands ----------

  /** `locale` is the host's: it names the tournament when they leave the name empty. */
  create(host: PublicUser, room: Room, input: CreateTournamentInput, locale: Locale = DEFAULT_LOCALE): string {
    const now = this.time.now();
    const id = newId();
    let players: PublicUser[];
    if (input.format === 'roundRobin') {
      const members = new Map(this.rooms.members(room.id).map((u) => [u.id, u]));
      players = input.playerIds.map((userId) => {
        const user = members.get(userId);
        if (!user) throw new UserError('BAD_REQUEST', /*i18n*/ 'Everyone you pick has to be in the room');
        return user;
      });
    } else {
      // The host plays by default; they can withdraw.
      players = [host];
    }
    const arena = input.format === 'arena';
    const i18n = i18nFor(locale);
    const name =
      input.name ?? (arena ? i18n._("{name}'s Arena", { name: host.name }) : i18n._("{name}'s Round Robin", { name: host.name }));
    const row: TournamentRow = {
      id,
      format: input.format,
      name,
      roomId: room.id,
      guildId: room.guildId,
      communityId: communityOf(room),
      host,
      timeControl: input.timeControl,
      durationMinutes: arena ? input.durationMinutes : null,
      status: 'waiting',
      startsAt: arena && input.startDelayMinutes > 0 ? now + input.startDelayMinutes * 60_000 : null,
      startedAt: null,
      endsAt: null,
      endedAt: null,
      round: 0,
      createdAt: now,
    };
    this.db.transaction((tx) => {
      tx.insert(tournaments).values(row).run();
      tx.insert(tournamentPlayers)
        .values(
          players.map((user, seed) => ({ tournamentId: id, userId: user.id, user, seed, paused: false, withdrawn: false, joinedAt: now })),
        )
        .run();
    });
    this.changed(row);
    this.advance(id);
    return id;
  }

  /** An Open Arena that starts by itself at `startsAt`; nobody hosts it and anyone may join. */
  createOpen(startsAt: number): string {
    const id = newId();
    const row: TournamentRow = {
      id,
      format: 'arena',
      // Pages show it in the reader's language (`OPEN_COMMUNITY`).
      name: 'Open Arena',
      roomId: OPEN_COMMUNITY,
      guildId: null,
      communityId: OPEN_COMMUNITY,
      host: ROK,
      timeControl: OPEN_ARENA.timeControl,
      durationMinutes: OPEN_ARENA.durationMinutes,
      status: 'waiting',
      startsAt,
      startedAt: null,
      endsAt: null,
      endedAt: null,
      round: 0,
      createdAt: this.time.now(),
    };
    this.db.insert(tournaments).values(row).run();
    this.changed(row);
    this.advance(id);
    return id;
  }

  /**
   * Arena only: anyone in a room of its community (any channel of the server, in any launch of Rok),
   * until the time is up; the Open Arena takes anyone. Joining again after withdrawing keeps your points.
   */
  join(user: PublicUser, id: string): void {
    const { t, players } = this.loadOrThrow(id);
    if (t.format !== 'arena') throw new UserError('BAD_REQUEST', /*i18n*/ 'The host picks who plays in a round robin');
    if (t.status === 'finishing' || t.status === 'finished') throw new UserError('CONFLICT', /*i18n*/ 'This arena is over');
    const community = communityOfTournament(t);
    if (isOpenArena(t)) this.safety.assertMayPlayStrangers(user.id);
    else if (!this.rooms.roomsOfUser(user.id).some((room) => communityOf(room) === community))
      throw new UserError('FORBIDDEN', /*i18n*/ 'Join the room first');
    const existing = players.find((p) => p.userId === user.id);
    if (existing) {
      this.updatePlayer(id, user.id, { user, withdrawn: false, paused: false });
    } else {
      const seed = players.reduce((max, p) => Math.max(max, p.seed + 1), 0);
      this.db
        .insert(tournamentPlayers)
        .values({ tournamentId: id, userId: user.id, user, seed, paused: false, withdrawn: false, joinedAt: this.time.now() })
        .run();
    }
    this.changed(t);
    this.advance(id);
  }

  /**
   * Arena: no more pairings (a game in progress still counts); you can join again later.
   * Round robin: before the start you're taken off the list; after it, your game in progress and
   * every game left count as losses.
   */
  withdraw(user: PublicUser, id: string): void {
    const { t, players, pairings } = this.loadOrThrow(id);
    const me = players.find((p) => p.userId === user.id);
    if (!me) throw notIn();
    if (t.status === 'finished') throw new UserError('CONFLICT', /*i18n*/ 'This tournament is over');
    if (me.withdrawn) return;
    if (t.format === 'roundRobin' && t.status === 'waiting') {
      if (players.length - 1 < 3) throw new UserError('CONFLICT', /*i18n*/ 'A round robin needs at least 3 players');
      this.db
        .delete(tournamentPlayers)
        .where(and(eq(tournamentPlayers.tournamentId, id), eq(tournamentPlayers.userId, user.id)))
        .run();
      this.changed(t);
      return;
    }
    this.updatePlayer(id, user.id, { withdrawn: true, paused: false });
    if (t.format === 'roundRobin') {
      const current = pairings.find((p) => isOpen(p) && (p.whiteId === user.id || p.blackId === user.id));
      if (current) this.settle(current, current.whiteId === user.id ? 'black' : 'white');
      this.afterResult(id);
    }
    this.changed(t);
  }

  /** Arena only: a paused player gets no new pairings. */
  pause(user: PublicUser, id: string, paused: boolean): void {
    const { t, players } = this.loadOrThrow(id);
    if (t.format !== 'arena') throw new UserError('BAD_REQUEST', /*i18n*/ 'Only arenas can be paused');
    const me = players.find((p) => p.userId === user.id);
    if (!me) throw notIn();
    if (me.withdrawn) throw new UserError('CONFLICT', /*i18n*/ 'Join again first');
    if (t.status === 'finished') throw new UserError('CONFLICT', /*i18n*/ 'This tournament is over');
    if (me.paused === paused) return;
    this.updatePlayer(id, user.id, { paused });
    this.changed(t);
    if (!paused) this.advance(id);
  }

  /** Host only. */
  start(user: PublicUser, id: string): void {
    const { t, players } = this.loadOrThrow(id);
    if (t.host.id !== user.id) throw new UserError('FORBIDDEN', /*i18n*/ 'Only the host can start it');
    if (t.status !== 'waiting') throw new UserError('CONFLICT', /*i18n*/ 'It already started');
    this.sessions.assertAcceptingGames();
    const now = this.time.now();
    if (t.format === 'arena') {
      if (players.filter((p) => !p.withdrawn).length < 2) throw new UserError('CONFLICT', /*i18n*/ 'Waiting for at least 2 players');
      this.beginArena(t, now);
      this.advance(id);
      return;
    }
    this.db.update(tournaments).set({ status: 'running', startedAt: now }).where(eq(tournaments.id, id)).run();
    this.events.emit('tournament.started', this.eventOf(t));
    this.afterResult(id);
  }

  /** Round robin host: end the round now; unfinished games are settled as described on the class. */
  forceNextRound(user: PublicUser, id: string): void {
    const { t, pairings } = this.loadOrThrow(id);
    if (t.format !== 'roundRobin') throw new UserError('BAD_REQUEST', /*i18n*/ 'Only round robins have rounds');
    if (t.host.id !== user.id) throw new UserError('FORBIDDEN', /*i18n*/ 'Only the host can do that');
    if (t.status !== 'running') throw new UserError('CONFLICT', /*i18n*/ "The tournament isn't running");
    for (const p of pairings) if (p.round === t.round && isOpen(p)) this.forceResolve(p);
    this.afterResult(id);
  }

  // ---------- reading ----------

  /**
   * The tournament as `viewer` sees it: the top of the standings with their own row, the newest pairings and
   * their part. Built from the tournament's shared base, so a thousand watchers cost one computation.
   */
  view(id: string, viewer: PublicUser | null): TournamentView {
    const base = this.base(id);
    const { t, loaded } = base;
    let standings = base.standings.slice(0, STANDINGS_WINDOW);
    const mine = viewer ? base.rankIndex.get(viewer.id) : undefined;
    if (mine !== undefined && mine >= STANDINGS_WINDOW) {
      // Your row and two either side, so you see who you're chasing.
      standings = [...standings, ...base.standings.slice(Math.max(STANDINGS_WINDOW, mine - 2), mine + 3)];
    }
    let you: TournamentYou | null = null;
    if (viewer) {
      const me = base.playerOf.get(viewer.id);
      you = {
        joined: !!me && !me.withdrawn,
        paused: me?.paused ?? false,
        withdrawn: me?.withdrawn ?? false,
        sessionId: base.playing.get(viewer.id) ?? null,
        next: me && t.format === 'roundRobin' ? this.nextGame(loaded, viewer.id, base.userOf) : null,
      };
    }
    return {
      id: t.id,
      format: t.format,
      name: t.name,
      status: t.status,
      communityId: communityOfTournament(t),
      host: t.host,
      timeControl: t.timeControl,
      durationMinutes: t.durationMinutes,
      startsAt: t.startsAt,
      startedAt: t.startedAt,
      endsAt: t.endsAt,
      endedAt: t.endedAt,
      round: t.round,
      totalRounds: t.format === 'roundRobin' ? roundCount(loaded.players.length) : 0,
      standings,
      playerCount: base.standings.length,
      activeCount: base.activeCount,
      pairings: base.pairings.slice(0, PAIRINGS_WINDOW),
      pairingCount: base.pairings.length,
      you,
      serverNow: this.time.now(),
      createdAt: t.createdAt,
    };
  }

  /** Standings rows in rank order whose player's name contains `query`, from `offset`. */
  standingsPage(id: string, offset: number, limit: number, query: string): TournamentPage<StandingRow> {
    const q = query.toLocaleLowerCase();
    const rows = q ? this.base(id).standings.filter((r) => r.user.name.toLocaleLowerCase().includes(q)) : this.base(id).standings;
    return { rows: rows.slice(offset, offset + limit), total: rows.length };
  }

  /** Pairings newest first, from `offset`. */
  pairingsPage(id: string, offset: number, limit: number): TournamentPage<PairingView> {
    const { pairings } = this.base(id);
    return { rows: pairings.slice(offset, offset + limit), total: pairings.length };
  }

  /** The viewer's game in progress and next round robin game: what `TournamentFollower` follows. */
  myGame(id: string, userId: string): TournamentMyGame {
    const base = this.base(id);
    const me = base.playerOf.get(userId);
    return {
      sessionId: base.playing.get(userId) ?? null,
      next: me && base.t.format === 'roundRobin' ? this.nextGame(base.loaded, userId, base.userOf) : null,
    };
  }

  /** The Open Arena that ended last, if that was after `since`. */
  lastOpenArena(since: number): { id: string; endedAt: number } | null {
    const row = this.db
      .select({ id: tournaments.id, endedAt: tournaments.endedAt })
      .from(tournaments)
      .where(and(eq(tournamentCommunity, OPEN_COMMUNITY), eq(tournaments.status, 'finished'), gt(tournaments.endedAt, since)))
      .orderBy(desc(tournaments.endedAt))
      .limit(1)
      .get();
    return row?.endedAt == null ? null : { id: row.id, endedAt: row.endedAt };
  }

  /** Everything a view needs that doesn't depend on the viewer, worked out once per change of the tournament. */
  private base(id: string): Base {
    const cached = this.bases.get(id);
    if (cached) return cached;
    const done = metrics.feedBuild('tournament');
    const loaded = this.loadOrThrow(id);
    const { t, players, pairings } = loaded;
    const users = new Map(players.map((p) => [p.userId, p.user]));
    const userOf = (userId: string): PublicUser => users.get(userId) ?? { id: userId, name: 'Gone', avatarUrl: '' };
    const playerOf = new Map(players.map((p) => [p.userId, p]));
    const playing = new Map<string, string>();
    for (const p of pairings) {
      if (!isOpen(p) || !p.sessionId) continue;
      playing.set(p.whiteId, p.sessionId);
      if (p.blackId) playing.set(p.blackId, p.sessionId);
    }
    const standings: StandingRow[] = this.standings(loaded).map(({ id: userId, score }, i) => {
      const player = playerOf.get(userId);
      return {
        rank: i + 1,
        user: userOf(userId),
        points: score.points,
        games: score.games,
        wins: score.wins,
        draws: score.draws,
        losses: score.losses,
        onFire: 'onFire' in score ? score.onFire : false,
        sheet: 'sheet' in score ? score.sheet : [],
        sonnebornBerger: 'sonnebornBerger' in score ? score.sonnebornBerger : 0,
        paused: player?.paused ?? false,
        withdrawn: player?.withdrawn ?? false,
        sessionId: playing.get(userId) ?? null,
      };
    });
    const base: Base = {
      t,
      loaded,
      userOf,
      playerOf,
      playing,
      standings,
      rankIndex: new Map(standings.map((r, i) => [r.user.id, i])),
      activeCount: players.filter((p) => !p.withdrawn).length,
      pairings: pairings
        .map((p) => ({
          id: p.id,
          round: p.round,
          white: userOf(p.whiteId),
          black: p.blackId === null ? null : userOf(p.blackId),
          sessionId: p.sessionId,
          result: p.result,
          forfeit: p.forfeit,
          startedAt: p.startedAt,
          endedAt: p.endedAt,
        }))
        .reverse(),
    };
    // Kept for the tournaments being watched; the oldest goes first.
    if (this.bases.size >= MAX_BASES) this.bases.delete(this.bases.keys().next().value ?? '');
    this.bases.set(id, base);
    done();
    return base;
  }

  /** Something about the tournament was written: the next view is worked out afresh. */
  private invalidate(id: string): void {
    this.bases.delete(id);
  }

  /**
   * Tournaments not over yet (newest first), then the most recently finished ones, as `viewerId` sees them
   * (whether they joined), or as anyone sees them without one.
   */
  summaries(communityId: string, viewerId?: string): TournamentSummary[] {
    const { list, joined } = this.listed(communityId);
    return viewerId === undefined ? list : list.map((s) => (joined.get(s.id)?.has(viewerId) ? { ...s, joined: true } : s));
  }

  /** The Open Arena being played, else the next one, as `viewerId` sees it. */
  openArena(viewerId: string): TournamentSummary | null {
    const list = this.summaries(OPEN_COMMUNITY, viewerId).filter((t) => t.status !== 'finished');
    return list.find((t) => t.status !== 'waiting') ?? list.toSorted((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))[0] ?? null;
  }

  /** The community's tournaments as its room snapshots list them, with who plays in each (for `joined`). */
  private section(communityId: string): BuiltSection<'tournaments'> {
    const { list, joined } = this.listed(communityId);
    return {
      shared: list,
      forViewer: (userId) =>
        list.some((s) => joined.get(s.id)?.has(userId))
          ? list.map((s) => (joined.get(s.id)?.has(userId) ? { ...s, joined: true } : s))
          : list,
    };
  }

  /**
   * The listed summaries, cached per community until a tournament there changes or the oldest listed result
   * ages out; at that moment its rooms are told, so stale results drop off without waiting for another change.
   */
  private listed(communityId: string): Listed {
    const now = this.time.now();
    const cached = this.summaryCache.get(communityId);
    if (cached && now < cached.expiresAt) return cached;
    const since = now - RECENT_MS;
    const active = this.db
      .select()
      .from(tournaments)
      .where(and(eq(tournamentCommunity, communityId), ne(tournaments.status, 'finished')))
      .orderBy(desc(tournaments.createdAt))
      .all();
    const recent = this.db
      .select()
      .from(tournaments)
      // Strictly newer than the cutoff, matching `now < expiresAt`: at the cutoff itself the result is gone.
      .where(and(eq(tournamentCommunity, communityId), eq(tournaments.status, 'finished'), gt(tournaments.endedAt, since)))
      .orderBy(desc(tournaments.endedAt))
      .limit(RECENT_LIMIT)
      .all();
    const rows = [...active, ...recent];
    const ids = rows.map((t) => t.id);
    const finishedIds = recent.map((t) => t.id);
    const players = ids.length
      ? this.db.select().from(tournamentPlayers).where(inArray(tournamentPlayers.tournamentId, ids)).orderBy(tournamentPlayers.seed).all()
      : [];
    // Only finished tournaments need their games, for the podium.
    const pairings = finishedIds.length
      ? this.db.select().from(tournamentPairings).where(inArray(tournamentPairings.tournamentId, finishedIds)).orderBy(sql`rowid`).all()
      : [];
    const byTournament = Map.groupBy(players, (p) => p.tournamentId);
    const joined = new Map<string, Set<string>>();
    const list = rows.map((t): TournamentSummary => {
      const own = byTournament.get(t.id) ?? [];
      const inIt = own.filter((p) => !p.withdrawn);
      joined.set(t.id, new Set(inIt.map((p) => p.userId)));
      const users = new Map(own.map((p) => [p.userId, p.user]));
      const podium =
        t.status === 'finished'
          ? this.standings({ t, players: own, pairings: pairings.filter((p) => p.tournamentId === t.id) }).slice(0, 3)
          : [];
      return {
        id: t.id,
        format: t.format,
        name: t.name,
        status: t.status,
        host: t.host,
        timeControl: t.timeControl,
        players: inIt.slice(0, SUMMARY_PLAYERS_PREVIEW).map((p) => p.user),
        playerCount: inIt.length,
        joined: false,
        startsAt: t.startsAt,
        endsAt: t.endsAt,
        round: t.round,
        totalRounds: t.format === 'roundRobin' ? roundCount(own.length) : 0,
        podium: podium.flatMap((s) => users.get(s.id) ?? []),
        createdAt: t.createdAt,
      };
    });
    const expiresAt = Math.min(...recent.map((t) => (t.endedAt ?? 0) + RECENT_MS), Number.POSITIVE_INFINITY);
    this.evictSummaries(communityId);
    const timer =
      expiresAt === Number.POSITIVE_INFINITY
        ? null
        : this.time.setTimeout(
            () => {
              this.evictSummaries(communityId);
              this.roomsChanged(communityId);
            },
            Math.max(0, expiresAt - now),
          );
    const entry: Listed = {
      list,
      joined,
      key: JSON.stringify([list, [...joined].map(([id, set]) => [id, [...set].join()])]),
      expiresAt,
      timer,
    };
    this.summaryCache.set(communityId, entry);
    return entry;
  }

  private evictSummaries(communityId: string): void {
    const cached = this.summaryCache.get(communityId);
    if (cached?.timer != null) this.time.clearTimeout(cached.timer);
    this.summaryCache.delete(communityId);
  }

  assertExists(id: string): void {
    this.loadOrThrow(id);
  }

  // ---------- internals: arena ----------

  private beginArena(t: TournamentRow, now: number): TournamentRow {
    const patch = { status: 'running' as const, startedAt: now, endsAt: now + (t.durationMinutes ?? 0) * 60_000 };
    this.db.update(tournaments).set(patch).where(eq(tournaments.id, t.id)).run();
    this.events.emit('tournament.started', this.eventOf(t));
    this.changed(t);
    return { ...t, ...patch };
  }

  /**
   * Does whatever is due (start, end of time, the finishing deadline), pairs free arena players,
   * and sets the timer for the next thing due.
   */
  private advance(id: string): void {
    const loaded = this.load(id);
    if (loaded?.t.format !== 'arena') return;
    const now = this.time.now();
    let { t } = loaded;
    // While the server drains for a deploy an arena doesn't start; the drain's end starts it.
    const canBegin = this.sessions.acceptingGames();
    if (t.status === 'waiting' && t.startsAt !== null && now >= t.startsAt && canBegin) t = this.beginArena(t, now);
    if (t.status === 'running' && t.endsAt !== null && now >= t.endsAt) {
      const done = !loaded.pairings.some(isOpen);
      const patch = done ? { status: 'finished' as const, endedAt: now } : { status: 'finishing' as const };
      this.db.update(tournaments).set(patch).where(eq(tournaments.id, id)).run();
      if (done) this.announceFinished(loaded);
      this.changed(t);
      t = { ...t, ...patch };
    }
    if (isOpenArena(t) && this.endNoShows(loaded, now)) {
      this.afterResult(id);
      return;
    }
    // Right after a restart, wait for players to reconnect: the safety net judges who has their game open.
    const settleAt = Math.max(finishDeadline(t), this.bootedAt + RECONNECT_GRACE_MS);
    if (t.status === 'finishing' && now >= settleAt) {
      for (const p of loaded.pairings) if (isOpen(p)) this.forceResolve(p);
      this.afterResult(id);
      return;
    }
    let due: number | null = null;
    if (t.status === 'waiting') due = canBegin || (t.startsAt ?? now) > now ? t.startsAt : null;
    if (t.status === 'finishing') due = settleAt;
    if (t.status === 'running') {
      const cooldown = this.pairArena({ ...loaded, t }, now);
      due = Math.min(t.endsAt ?? Number.POSITIVE_INFINITY, cooldown ?? Number.POSITIVE_INFINITY);
    }
    if (due !== null && isOpenArena(t)) for (const p of loaded.pairings) due = Math.min(due, this.awaitsFirstMove(p)?.until ?? due);
    this.setTimer(id, due);
  }

  /** Whose first move an Open Arena game waits for, and until when; null once both made theirs. */
  private awaitsFirstMove(pairing: PairingRow): { userId: string; until: number } | null {
    const { sessionId, whiteId, blackId, startedAt } = pairing;
    if (!isOpen(pairing) || !sessionId || !blackId || this.begun.has(sessionId)) return null;
    const plies = this.pliesOf(sessionId);
    if (plies === null) return null;
    if (plies >= 2) {
      this.begun.add(sessionId);
      return null;
    }
    // After a restart players get time to come back first.
    const from = startedAt < this.bootedAt ? this.bootedAt + RECONNECT_GRACE_MS : startedAt;
    // Black's time doesn't shrink when White takes all of theirs.
    return { userId: plies === 0 ? whiteId : blackId, until: from + (plies + 1) * FIRST_MOVE_MS };
  }

  /** Calls off Open Arena games still waiting for a first move and pauses whoever owed it. Returns whether there were any. */
  private endNoShows({ pairings }: Loaded, now: number): boolean {
    let any = false;
    for (const p of pairings) {
      const late = this.awaitsFirstMove(p);
      if (!late || !p.sessionId || late.until > now) continue;
      any = true;
      this.updatePlayer(p.tournamentId, late.userId, { paused: true });
      this.resolve(p, pairingResultOf(this.adjudicate(p.sessionId, { kind: 'aborted', winners: [], reason: 'aborted' })), false);
    }
    return any;
  }

  /** Moves played in a game, or null when it isn't there. */
  private pliesOf(sessionId: string): number | null {
    const view = this.sessionView(sessionId);
    return view?.mode === 'standard' && view.game ? view.game.moves.length : null;
  }

  /** Starts games for the free players. Returns when to look again: the next player free, or a first move overdue. */
  private pairArena({ t, players, pairings }: Loaded, now: number): number | null {
    const busy = new Set(pairings.filter(isOpen).flatMap((p) => [p.whiteId, p.blackId ?? '']));
    const open = isOpenArena(t);
    const online = (userId: string) => this.rooms.isOnline(userId) || (open && this.presence.isOnline(userId));
    const available = players.filter((p) => !p.withdrawn && !p.paused && online(p.userId));
    const lastEnded = new Map<string, number>();
    for (const p of pairings) {
      if (p.endedAt === null) continue;
      for (const u of [p.whiteId, p.blackId]) if (u !== null) lastEnded.set(u, Math.max(lastEnded.get(u) ?? 0, p.endedAt));
    }
    let nextFree: number | null = null;
    const free = new Set<string>();
    /** Everyone who is free or will be soon: not whoever plays elsewhere, for who knows how long. */
    const reachable: string[] = [];
    for (const p of available) {
      if (busy.has(p.userId)) {
        reachable.push(p.userId);
        continue;
      }
      const readyAt = (lastEnded.get(p.userId) ?? 0) + PAIR_COOLDOWN_MS;
      // Joining the Open Arena doesn't tie anyone to a table: whoever is in another game is left to finish it.
      if (open && readyAt <= now && this.sessions.playingNow(p.userId)) {
        nextFree = Math.min(nextFree ?? Infinity, now + BUSY_RECHECK_MS);
        continue;
      }
      reachable.push(p.userId);
      if (readyAt <= now) free.add(p.userId);
      else nextFree = Math.min(nextFree ?? readyAt, readyAt);
    }
    const games = pairings.map(asGame);
    const standings = this.standings({ t, players, pairings });
    const byPlayer = gamesByPlayer(games);
    const candidates: ArenaCandidate[] = standings
      .filter((s) => free.has(s.id))
      .map((s) => ({ id: s.id, points: s.score.points, ...history(s.id, byPlayer.get(s.id) ?? []) }));
    const users = new Map(players.map((p) => [p.userId, p.user]));
    const apartFrom = new Map(candidates.map((c) => [c.id, this.safety.apartFrom(c.id)]));
    const apart = (a: string, b: string) => apartFrom.get(a)?.has(b) ?? false;
    for (const pair of pairArena(candidates, reachable, this.random, apart)) {
      const white = users.get(pair.white);
      const black = users.get(pair.black);
      if (!white || !black) continue;
      this.startArenaGame(t, white, black);
      if (open) nextFree = Math.min(nextFree ?? Infinity, now + FIRST_MOVE_MS);
    }
    return nextFree;
  }

  // ---------- internals: round robin ----------

  /**
   * Moves a running round robin along: launches planned games that have no session yet (a restart
   * between planning and launching), and plans the next round once every game of the current one
   * has a result. Finishes after the last round.
   */
  private advanceRounds(id: string): void {
    for (;;) {
      const loaded = this.load(id);
      if (!loaded) return;
      const { t, players, pairings } = loaded;
      if (t.status !== 'running') return;
      const current = pairings.filter((p) => p.round === t.round);
      const unlaunched = current.filter((p) => isOpen(p) && p.sessionId === null);
      if (unlaunched.length > 0) {
        const users = new Map(players.map((p) => [p.userId, p.user]));
        for (const p of unlaunched) this.launch(t, p, users);
        this.changed(t);
      }
      if (current.some(isOpen)) return;
      const games = roundRobinSchedule(players.map((p) => p.userId))[t.round];
      if (!games) {
        this.finish(t);
        return;
      }
      this.planRound(t, t.round + 1, games, players);
    }
  }

  /**
   * Commits the round number together with its whole pairing plan (byes and forfeits already
   * settled, games waiting for a session). Pairing ids are stable per round and board, so a plan
   * is never written twice.
   */
  private planRound(t: TournamentRow, round: number, games: ScheduledGame[], players: PlayerRow[]): void {
    const byId = new Map(players.map((p) => [p.userId, p]));
    const now = this.time.now();
    const rows = games.flatMap((g, board): PairingRow[] => {
      const white = byId.get(g.white);
      if (!white) return [];
      const base = { id: `${t.id}.${round}.${board}`, tournamentId: t.id, round, whiteId: white.userId, sessionId: null, startedAt: now };
      if (g.black === null) return [{ ...base, blackId: null, result: 'bye' as const, forfeit: false, endedAt: now }];
      const black = byId.get(g.black);
      if (!black) return [];
      if (white.withdrawn || black.withdrawn) {
        const result: PairingResult = white.withdrawn && black.withdrawn ? 'doubleForfeit' : white.withdrawn ? 'black' : 'white';
        return [{ ...base, blackId: black.userId, result, forfeit: true, endedAt: now }];
      }
      return [{ ...base, blackId: black.userId, result: null, forfeit: false, endedAt: null }];
    });
    this.db.transaction((tx) => {
      tx.update(tournaments).set({ round }).where(eq(tournaments.id, t.id)).run();
      if (rows.length > 0) tx.insert(tournamentPairings).values(rows).onConflictDoNothing().run();
    });
    this.changed(t);
  }

  private nextGame(loaded: Loaded, userId: string, userOf: (id: string) => PublicUser): TournamentYou['next'] {
    const { t, players } = loaded;
    if (t.status === 'finished') return null;
    const schedule = roundRobinSchedule(players.map((p) => p.userId));
    for (let round = t.round + 1; round <= schedule.length; round++) {
      const game = schedule[round - 1]?.find((g) => g.white === userId || g.black === userId);
      if (!game) continue;
      if (game.black === null) return { round, opponent: null, color: null };
      const white = game.white === userId;
      return { round, opponent: userOf(white ? game.black : game.white), color: white ? 'white' : 'black' };
    }
    return null;
  }

  // ---------- internals: games and results ----------

  private startSession(t: TournamentRow, white: PublicUser, black: PublicUser): string {
    return this.sessions.startMatch({
      mode: 'standard',
      config: { timeControl: t.timeControl, color: 'white', rated: true },
      players: [white, black],
      roomId: this.gameRoomId(t, white, black),
      guildId: t.guildId,
      origin: { kind: 'tournament', tournamentId: t.id },
    });
  }

  /**
   * An arena pairing. The session and the pairing that points at it commit in one SQLite
   * transaction (both services share the connection), so a crash can't leave a game the
   * tournament doesn't know about.
   */
  private startArenaGame(t: TournamentRow, white: PublicUser, black: PublicUser): void {
    this.db.transaction((tx) => {
      const sessionId = this.startSession(t, white, black);
      tx.insert(tournamentPairings)
        .values({
          id: newId(),
          tournamentId: t.id,
          round: 0,
          whiteId: white.id,
          blackId: black.id,
          sessionId,
          result: null,
          forfeit: false,
          startedAt: this.time.now(),
          endedAt: null,
        })
        .run();
    });
    this.invalidate(t.id);
    // The two players hear about their game at once (`myGame`); the standings show it as playing.
    this.events.notify(tournamentTopic(t.id));
  }

  /** Starts (or restarts) the game of a planned pairing; the session and the link commit together. */
  private launch(t: TournamentRow, pairing: PairingRow, users: ReadonlyMap<string, PublicUser>): void {
    const white = users.get(pairing.whiteId);
    const black = pairing.blackId === null ? undefined : users.get(pairing.blackId);
    if (!white || !black) return;
    this.db.transaction((tx) => {
      const sessionId = this.startSession(t, white, black);
      tx.update(tournamentPairings).set({ sessionId }).where(eq(tournamentPairings.id, pairing.id)).run();
    });
    this.invalidate(t.id);
    // The two players hear about their game at once (`myGame`); the standings show it as playing.
    this.events.notify(tournamentTopic(t.id));
  }

  /** Scores a finished session once; a repeat (or a session the tournament already settled) is ignored. */
  private sessionEnded(sessionId: string, sessionResult: SessionResult): void {
    const pairing = this.db.select().from(tournamentPairings).where(eq(tournamentPairings.sessionId, sessionId)).get();
    if (!pairing || pairing.result !== null || this.adjudicating.has(sessionId)) return;
    const t = this.db.select().from(tournaments).where(eq(tournaments.id, pairing.tournamentId)).get();
    if (!t) return;
    const result = pairingResultOf(sessionResult);
    // Neither player had the game open for a while (the session ended it as idle): no-shows.
    if (sessionResult.reason === IDLE_REASON) {
      if (t.format === 'arena') {
        // Like lichess: no-shows stop getting games until they come back and resume.
        for (const userId of [pairing.whiteId, pairing.blackId]) if (userId) this.updatePlayer(t.id, userId, { paused: true });
        this.resolve(pairing, 'aborted', false);
      } else {
        this.resolve(pairing, 'doubleForfeit', true);
      }
      this.afterResult(t.id);
      return;
    }
    if (result === 'aborted' && t.format === 'roundRobin' && t.status === 'running') {
      // Every round robin game has to be played: an aborted one starts over.
      const players = new Map(this.playersOf(t.id).map((p) => [p.userId, p.user]));
      const white = players.get(pairing.whiteId);
      const black = pairing.blackId === null ? undefined : players.get(pairing.blackId);
      if (white && black) {
        this.launch(t, pairing, players);
        this.changed(t);
        return;
      }
    }
    if (result === 'aborted' && isOpenArena(t) && this.time.now() - pairing.startedAt >= FIRST_MOVE_PATIENCE_MS) {
      const late = this.awaitsFirstMove(pairing);
      if (late) this.updatePlayer(t.id, late.userId, { paused: true });
    }
    this.resolve(pairing, result, false);
    this.afterResult(t.id);
  }

  private resolve(pairing: PairingRow, result: PairingResult, forfeit: boolean): void {
    this.invalidate(pairing.tournamentId);
    if (pairing.sessionId) this.begun.delete(pairing.sessionId);
    this.db
      .update(tournamentPairings)
      .set({ result, forfeit, endedAt: this.time.now() })
      .where(and(eq(tournamentPairings.id, pairing.id), isNull(tournamentPairings.result)))
      .run();
  }

  /** Settles a game the tournament can't wait for; see the class comment. */
  private forceResolve(pairing: PairingRow): void {
    const view = pairing.sessionId ? this.sessionView(pairing.sessionId) : null;
    const there = (seat: string) => view?.status === 'active' && (view.seats.find((s) => s.id === seat)?.connected ?? false);
    const white = there('white');
    const black = there('black');
    this.settle(pairing, white && black ? 'draw' : white ? 'white' : black ? 'black' : 'doubleForfeit');
  }

  /**
   * Gives a pairing the tournament's decision and ends its board with the same result, so the
   * standings, the live board and the saved replay agree. If the board ended on its own first (a
   * clock that was already down, or it was already over), that result counts instead.
   */
  private settle(pairing: PairingRow, decided: PairingResult): void {
    const sessionId = pairing.sessionId;
    if (!sessionId || !this.sessionView(sessionId)) {
      this.resolve(pairing, decided, true);
      return;
    }
    const wanted = sessionResultOf(decided);
    const stored = this.adjudicate(sessionId, wanted);
    const ours = stored.kind === wanted.kind && stored.reason === wanted.reason && stored.winners.join() === wanted.winners.join();
    const natural = pairingResultOf(stored);
    // A board that ended without a result (aborted) has nothing to contradict, so the decision stands.
    if (ours || natural === 'aborted') this.resolve(pairing, decided, true);
    else this.resolve(pairing, natural, false);
  }

  /** Ends a board; the caller records the pairing, not the 'session.finished' this emits on the way. */
  private adjudicate(sessionId: string, result: SessionResult): SessionResult {
    this.adjudicating.add(sessionId);
    try {
      return this.sessions.adjudicate(sessionId, result);
    } finally {
      this.adjudicating.delete(sessionId);
    }
  }

  private sessionView(sessionId: string) {
    try {
      return this.sessions.view(sessionId, null);
    } catch {
      return null;
    }
  }

  /** After any result: pair again (arena), end a finishing arena, or move the round robin on. */
  private afterResult(id: string): void {
    const loaded = this.load(id);
    if (!loaded) return;
    const { t, pairings } = loaded;
    this.changed(t);
    if (t.format === 'roundRobin') {
      this.advanceRounds(id);
      return;
    }
    if (t.status === 'finishing' && !pairings.some(isOpen)) {
      this.finish(t);
      return;
    }
    this.advance(id);
  }

  private finish(t: TournamentRow): void {
    this.db.update(tournaments).set({ status: 'finished', endedAt: this.time.now() }).where(eq(tournaments.id, t.id)).run();
    this.setTimer(t.id, null);
    const loaded = this.load(t.id);
    if (loaded) this.announceFinished(loaded);
    this.changed(t);
  }

  private eventOf(t: TournamentRow): TournamentEvent {
    return { tournamentId: t.id, communityId: communityOfTournament(t), format: t.format, name: t.name };
  }

  /** Tells the rest of the server a tournament is over, with who came first. */
  private announceFinished(loaded: Loaded): void {
    const counted = loaded.pairings.some((p) => p.result !== null && p.result !== 'aborted');
    const winnerId = counted ? (this.standings(loaded)[0]?.id ?? null) : null;
    this.events.emit('tournament.finished', { ...this.eventOf(loaded.t), winnerId });
  }

  // ---------- internals: storage, timers ----------

  private standings({ t, players, pairings }: Loaded) {
    const ids = players.map((p) => p.userId);
    if (t.format === 'roundRobin') return roundRobinStandings(ids, pairings.map(asGame));
    // Streaks follow the order games ended in.
    const ended = pairings.filter((p) => p.endedAt !== null).sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0));
    return arenaStandings(ids, ended.map(asGame));
  }

  private load(id: string): Loaded | null {
    const t = this.db.select().from(tournaments).where(eq(tournaments.id, id)).get();
    if (!t) return null;
    const pairings = this.db.select().from(tournamentPairings).where(eq(tournamentPairings.tournamentId, id)).orderBy(sql`rowid`).all();
    return { t, players: this.playersOf(id), pairings };
  }

  private loadOrThrow(id: string): Loaded {
    const loaded = this.load(id);
    if (!loaded) throw notFound();
    return loaded;
  }

  private playersOf(id: string): PlayerRow[] {
    return this.db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tournamentId, id)).orderBy(tournamentPlayers.seed).all();
  }

  private updatePlayer(id: string, userId: string, patch: Partial<Pick<PlayerRow, 'user' | 'paused' | 'withdrawn'>>): void {
    this.invalidate(id);
    this.db
      .update(tournamentPlayers)
      .set(patch)
      .where(and(eq(tournamentPlayers.tournamentId, id), eq(tournamentPlayers.userId, userId)))
      .run();
  }

  private runningArenasOf(userId: string): string[] {
    return this.db
      .select({ id: tournaments.id })
      .from(tournaments)
      .innerJoin(tournamentPlayers, eq(tournamentPlayers.tournamentId, tournaments.id))
      .where(and(eq(tournaments.format, 'arena'), eq(tournaments.status, 'running'), eq(tournamentPlayers.userId, userId)))
      .all()
      .map((r) => r.id);
  }

  /**
   * Tells the tournament's watchers. The community's rooms hear only when what they list changed (status,
   * players, round, podium), not on every result of a busy arena.
   */
  private changed(t: TournamentRow): void {
    this.invalidate(t.id);
    this.events.notify(tournamentTopic(t.id));
    const community = communityOfTournament(t);
    const before = this.summaryCache.get(community)?.key;
    this.evictSummaries(community);
    // The Open Arena is in every page's hub instead of a room.
    if (isOpenArena(t)) {
      if (before === undefined || this.listed(community).key !== before) this.events.notify(HUB_TOPIC);
      return;
    }
    // Nobody there is looking: the list is worked out when a room opens.
    if (this.rooms.roomsIn(community).length === 0) return;
    if (before === undefined || this.listed(community).key !== before) this.roomsChanged(community);
  }

  private roomsChanged(communityId: string): void {
    for (const room of this.rooms.roomsIn(communityId)) this.rooms.changed(room.id);
  }

  /**
   * The room a new game is listed in: a room of the community its white (else black) player is in
   * right now, so it shows with them even after the room the tournament started in has closed.
   */
  private gameRoomId(t: TournamentRow, white: PublicUser, black: PublicUser): string | null {
    if (isOpenArena(t)) return null;
    const rooms = this.rooms.roomsIn(communityOfTournament(t));
    for (const user of [white, black]) {
      const room = rooms.find((r) => this.rooms.isMember(r.id, user.id));
      if (room) return room.id;
    }
    return t.roomId;
  }

  private setTimer(id: string, at: number | null): void {
    const previous = this.timers.get(id);
    if (previous !== undefined) this.time.clearTimeout(previous);
    this.timers.delete(id);
    if (at === null) return;
    const handle = this.time.setTimeout(
      () => {
        this.timers.delete(id);
        try {
          this.advance(id);
        } catch (err) {
          // Tagged here, then thrown on as before: the process-level handler skips an error already reported.
          captureError(err, { job: 'tournament-timer', mode: 'arena' });
          throw err;
        }
      },
      Math.max(0, at - this.time.now()),
    );
    this.timers.set(id, handle);
  }

  /**
   * After a restart: settle games that ended while nobody was listening, then pick up where each
   * tournament was: arena timers resume (keeping their wall-clock end; one whose time ran out during
   * the downtime starts finishing), and round robins launch planned games or plan the next round.
   */
  private resume(): void {
    const rows = this.db.select().from(tournaments).where(ne(tournaments.status, 'finished')).all();
    for (const t of rows) {
      const open = this.db
        .select()
        .from(tournamentPairings)
        .where(and(eq(tournamentPairings.tournamentId, t.id), isNull(tournamentPairings.result)))
        .all();
      for (const p of open) {
        if (!p.sessionId) continue;
        const view = this.sessionView(p.sessionId);
        if (!view) this.sessionEnded(p.sessionId, { kind: 'aborted', winners: [], reason: 'aborted' });
        else if (view.status !== 'active' && view.result) this.sessionEnded(p.sessionId, view.result);
      }
      if (t.format === 'roundRobin') this.advanceRounds(t.id);
      else this.advance(t.id);
    }
  }
}
