import { ratingPool } from '@rok/rules';
import {
  MATCH_CONFIRM_MS,
  MATCH_TIMES,
  type MatchmakingStats,
  type MatchTime,
  type PublicUser,
  type RatingPool,
  type RatingValue,
  type SearchView,
} from '@rok/shared';
import { gte, lt } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { UserError } from '../../i18n';
import { everyDay } from '../../platform/daily';
import { captureError } from '../../platform/errors';
import type { EventBus } from '../../platform/events';
import { newId } from '../../platform/ids';
import { metrics } from '../../platform/metrics';
import { hubTopic, type PresenceService } from '../../platform/presence';
import { MATCHMAKING_SOURCE } from '../../sessions/schema';
import { IDLE_REASON, type SessionFinishedEvent, type SessionService } from '../../sessions/service';
import type { TimeSource } from '../../sessions/time';
import type { LadderService } from '../rating/ladder';
import type { SafetyService } from '../safety/service';
import { matchmakingLog } from './schema';

declare module '../../platform/events' {
  interface AppEvents {
    /** Someone has been looking for ALERT_AFTER_MS without an opponent. Once per search. */
    'matchmaking.waiting': { userId: string; times: readonly MatchTime[] };
  }
}

/** How a search ended. */
export type SearchOutcome = 'played' | 'left' | 'gone' | 'otherGame' | 'missed' | 'off';
/** How a game it led to ended. */
export type GameEnding = 'finished' | 'abandoned' | 'aborted';

const DAY_MS = 24 * 60 * 60_000;
const LOG_DAYS = 90;
const STATS_DAYS = 7;

/** The search widens this often: looks again for a pair, and tells the searcher the new range. */
export const WIDEN_EVERY_MS = 5_000;
const FIRST_RANGE = 100;
const WIDEN_BY = 50;
/** From here any rating will do: a lopsided game beats no game. */
const ANY_RATING_AFTER_MS = 90_000;

/** A search nobody was found for by now is worth telling others about (`OpponentAlerts`). */
export const ALERT_AFTER_MS = 10_000;

/** This many offers missed or turned down in a row and searching takes a break. */
const MAX_MISSES = 3;
export const MISS_PAUSE_MS = 2 * 60_000;

interface Search {
  user: PublicUser;
  times: MatchTime[];
  /** Everyone ratings at each speed it could play. */
  ratings: Record<RatingPool, RatingValue>;
  since: number;
  /** Kept apart by a block, either way. */
  avoid: Set<string>;
  offer: Offer | null;
  /** `matchmaking.waiting` went out for it. */
  told: boolean;
}

interface Offer {
  id: string;
  time: MatchTime;
  players: [Search, Search];
  ready: Set<string>;
  deadlineAt: number;
  timer: unknown;
}

export interface MatchmakingDeps {
  db: Db;
  events: EventBus;
  presence: PresenceService;
  sessions: SessionService;
  ladder: LadderService;
  safety: SafetyService;
  time: TimeSource;
  random: () => number;
}

const widened = (waited: number) => FIRST_RANGE + WIDEN_BY * Math.floor(Math.min(waited, ANY_RATING_AFTER_MS) / WIDEN_EVERY_MS);

/** How far from their own rating someone who waited `waited` accepts; Infinity: anyone. */
export function rangeAfter(waited: number): number {
  return waited >= ANY_RATING_AFTER_MS ? Number.POSITIVE_INFINITY : widened(waited);
}

/**
 * How far apart two searches may be: the middle of both ranges, so a fresh search isn't handed a mismatch just
 * because the other waited long. Anyone goes only once both have waited that long.
 */
export function sharedRange(a: number, b: number): number {
  return rangeAfter(Math.min(a, b)) === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : (widened(a) + widened(b)) / 2;
}

/** 3+2 and 5+0 are Blitz, 10+0 is Rapid: each has its own rating. */
const poolOf = (time: MatchTime): RatingPool => ratingPool(MATCH_TIMES[time]);

/**
 * Find an opponent: one search for rated Classic across every server and the website. The longest wait gets the
 * closest rating first, in a range that widens every few seconds. Both players confirm before the game starts,
 * so nobody plays against an empty chair; whoever confirmed goes back to searching, with their wait kept, when
 * the other doesn't. Searches live in memory: a restart ends them.
 */
export class MatchmakingService {
  private readonly db: Db;
  private readonly events: EventBus;
  private readonly presence: PresenceService;
  private readonly sessions: SessionService;
  private readonly ladder: LadderService;
  private readonly safety: SafetyService;
  private readonly time: TimeSource;
  private readonly random: () => number;
  /** By user id, longest wait first. */
  private readonly searches = new Map<string, Search>();
  private readonly misses = new Map<string, { count: number; until: number }>();
  private timer: unknown = null;
  private readonly unsubscribe: (() => void)[];

  constructor(deps: MatchmakingDeps) {
    this.db = deps.db;
    this.events = deps.events;
    this.presence = deps.presence;
    this.sessions = deps.sessions;
    this.ladder = deps.ladder;
    this.safety = deps.safety;
    this.time = deps.time;
    this.random = deps.random;
    this.unsubscribe = [
      this.events.on('player.presence', ({ userId, online }) => {
        if (!online) this.leave(userId, 'gone');
      }),
      // Any game: a challenge accepted in another tab, a tournament pairing, a table that started.
      this.events.on('session.started', ({ userIds }) => {
        for (const userId of userIds) this.end(userId, 'otherGame');
      }),
      this.events.on('player.suspended', ({ userId }) => this.end(userId, 'off')),
      this.events.on('player.blocked', ({ userId, blockedId }) => this.keepApart(userId, blockedId)),
      this.events.on('matchmaking.switched', ({ on }) => {
        if (!on) this.endAll();
      }),
      this.events.on('server.drain', ({ draining }) => {
        if (draining) this.endAll();
      }),
      this.events.on('session.finished', (e) => this.finished(e)),
      everyDay(this.time, 'old-matchmaking-log', () => {
        this.db
          .delete(matchmakingLog)
          .where(lt(matchmakingLog.at, this.time.now() - LOG_DAYS * DAY_MS))
          .run();
      }),
    ];
  }

  stop(): void {
    for (const off of this.unsubscribe) off();
    for (const search of this.searches.values()) if (search.offer) this.time.clearTimeout(search.offer.timer);
    if (this.timer !== null) this.time.clearTimeout(this.timer);
    this.searches.clear();
  }

  // ---------- commands ----------

  /** Starts looking, or changes the clocks of a search already on (the wait is kept). */
  search(user: PublicUser, times: MatchTime[]): void {
    if (!this.safety.matchmakingOn)
      throw new UserError('SERVICE_UNAVAILABLE', /*i18n*/ 'Find an opponent is closed right now. Try again later.');
    this.safety.assertMayPlayStrangers(user.id);
    this.sessions.assertAcceptingGames();
    if (this.sessions.playingNow(user.id)) throw new UserError('CONFLICT', /*i18n*/ 'Finish your game first.');
    if (this.pausedUntil(user.id) !== null) {
      throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'You missed a few games in a row. Searching opens again in a moment.');
    }
    // A page that never opened its hub couldn't hear about an opponent.
    if (!this.presence.isHere(user.id)) throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Connection lost. Try again.');
    const existing = this.searches.get(user.id);
    if (existing?.offer) throw new UserError('CONFLICT', /*i18n*/ 'We already found someone. Answer that first.');
    const ratings = Object.fromEntries(
      (['bullet', 'blitz', 'rapid'] as const).map((pool) => [pool, this.ladder.current([user.id], pool, null)[user.id]!]),
    ) as Record<RatingPool, RatingValue>;
    if (existing) Object.assign(existing, { user, times, ratings });
    else {
      this.searches.set(user.id, {
        user,
        times,
        ratings,
        since: this.time.now(),
        avoid: this.safety.apartFrom(user.id),
        offer: null,
        told: false,
      });
    }
    this.events.notify(hubTopic(user.id));
    this.pair();
  }

  /** Stops looking, or closed Rok; with an opponent waiting for an answer, that's a no. */
  leave(userId: string, outcome: 'left' | 'gone' = 'left'): void {
    const search = this.searches.get(userId);
    if (!search) return;
    if (search.offer) this.miss(userId);
    this.end(userId, outcome);
  }

  /** "I'm ready": the game starts once both said so. */
  ready(userId: string, offerId: string): void {
    const offer = this.searches.get(userId)?.offer;
    if (offer?.id !== offerId) throw new UserError('NOT_FOUND', /*i18n*/ 'That game is gone. Still looking for another one.');
    offer.ready.add(userId);
    if (offer.ready.size === 2) this.start(offer);
    else for (const p of offer.players) this.events.notify(hubTopic(p.user.id));
  }

  // ---------- reading ----------

  view(userId: string): SearchView | null {
    const search = this.searches.get(userId);
    if (!search) return null;
    const { offer } = search;
    const range = rangeAfter(this.time.now() - search.since);
    const opponent = offer && (offer.players[0] === search ? offer.players[1] : offer.players[0]);
    return {
      times: search.times,
      since: search.since,
      range: Number.isFinite(range) ? range : null,
      offer:
        offer && opponent
          ? {
              id: offer.id,
              time: offer.time,
              opponent: opponent.user,
              rating: search.ratings[poolOf(offer.time)],
              opponentRating: opponent.ratings[poolOf(offer.time)],
              youReady: offer.ready.has(userId),
              opponentReady: offer.ready.has(opponent.user.id),
              deadlineAt: offer.deadlineAt,
            }
          : null,
    };
  }

  /** When someone who kept missing games may search again; null when they may now. */
  pausedUntil(userId: string): number | null {
    const until = this.misses.get(userId)?.until ?? 0;
    return until > this.time.now() ? until : null;
  }

  isSearching(userId: string): boolean {
    return this.searches.has(userId);
  }

  /** Still looking, with nobody found yet. */
  isWaiting(userId: string): boolean {
    return this.searches.get(userId)?.offer === null;
  }

  get searching(): number {
    return this.searches.size;
  }

  /** The last STATS_DAYS in numbers. */
  stats(): MatchmakingStats {
    const rows = this.db
      .select()
      .from(matchmakingLog)
      .where(gte(matchmakingLog.at, this.time.now() - STATS_DAYS * DAY_MS))
      .all();
    const searches = rows.filter((r) => r.kind === 'search');
    const waits = searches.flatMap((r) => (r.outcome === 'played' && r.waitMs !== null ? [r.waitMs] : [])).sort((a, b) => a - b);
    const games = rows.filter((r) => r.kind === 'game');
    return {
      days: STATS_DAYS,
      searches: searches.length,
      played: waits.length,
      medianWaitMs: waits[Math.floor(waits.length / 2)] ?? null,
      games: games.length,
      abandoned: games.filter((r) => r.outcome !== 'finished').length,
      searchingNow: this.searches.size,
      online: this.presence.online,
    };
  }

  // ---------- pairing ----------

  /** Pairs whoever can be paired now, and looks again in a moment while anyone is left. */
  private pair(): void {
    const now = this.time.now();
    const free = [...this.searches.values()].filter((s) => !s.offer && this.presence.isHere(s.user.id));
    for (const a of free) {
      if (a.offer) continue;
      let best: { search: Search; time: MatchTime; gap: number } | null = null;
      for (const b of free) {
        if (b === a || b.offer || a.avoid.has(b.user.id) || b.avoid.has(a.user.id)) continue;
        const range = sharedRange(now - a.since, now - b.since);
        for (const time of a.times) {
          if (!b.times.includes(time)) continue;
          const pool = poolOf(time);
          const gap = Math.abs(a.ratings[pool].rating - b.ratings[pool].rating);
          if (gap <= range && (!best || gap < best.gap)) best = { search: b, time, gap };
        }
      }
      if (best) this.offer(a, best.search, best.time);
    }
    this.schedule();
  }

  /** Comes back every WIDEN_EVERY_MS while anyone is looking. A timer that runs is left alone: others starting and stopping mustn't put it off. */
  private schedule(): void {
    if (this.searches.size === 0) {
      if (this.timer !== null) this.time.clearTimeout(this.timer);
      this.timer = null;
      return;
    }
    this.timer ??= this.time.setTimeout(() => {
      this.timer = null;
      for (const s of this.searches.values()) if (!s.offer) this.events.notify(hubTopic(s.user.id));
      this.pair();
      const now = this.time.now();
      for (const s of this.searches.values()) {
        if (s.offer || s.told || now - s.since < ALERT_AFTER_MS) continue;
        s.told = true;
        this.events.emit('matchmaking.waiting', { userId: s.user.id, times: s.times });
      }
    }, WIDEN_EVERY_MS);
  }

  private offer(a: Search, b: Search, time: MatchTime): void {
    const offer: Offer = {
      id: newId(),
      time,
      players: [a, b],
      ready: new Set(),
      deadlineAt: this.time.now() + MATCH_CONFIRM_MS,
      timer: null,
    };
    offer.timer = this.time.setTimeout(() => this.expire(offer), MATCH_CONFIRM_MS);
    for (const p of offer.players) {
      p.offer = offer;
      this.events.notify(hubTopic(p.user.id));
    }
  }

  private start(offer: Offer): void {
    this.time.clearTimeout(offer.timer);
    const now = this.time.now();
    // Taken out first: session.started would log them as having started some other game.
    for (const p of offer.players) {
      p.offer = null;
      this.searches.delete(p.user.id);
      this.misses.delete(p.user.id);
    }
    try {
      this.sessions.startMatch({
        mode: 'standard',
        config: { timeControl: MATCH_TIMES[offer.time], color: this.random() < 0.5 ? 'white' : 'black', rated: true },
        players: offer.players.map((p) => p.user),
        // No room and no server: only the Everyone rating moves.
        roomId: null,
        guildId: null,
        origin: { kind: 'external', source: MATCHMAKING_SOURCE },
      });
      for (const p of offer.players) this.log('search', 'played', now - p.since);
    } catch (err) {
      captureError(err, { job: 'matchmaking' });
      for (const p of offer.players) this.log('search', 'off', now - p.since);
    }
    for (const p of offer.players) this.events.notify(hubTopic(p.user.id));
  }

  /** Time ran out: whoever was ready keeps searching, whoever wasn't is out. */
  private expire(offer: Offer): void {
    const absent = offer.players.filter((p) => !offer.ready.has(p.user.id));
    this.dissolve(offer);
    for (const p of absent) {
      this.miss(p.user.id);
      this.remove(p, 'missed');
    }
    this.pair();
  }

  /** Both are free again. */
  private dissolve(offer: Offer): void {
    this.time.clearTimeout(offer.timer);
    for (const p of offer.players) {
      p.offer = null;
      this.events.notify(hubTopic(p.user.id));
    }
  }

  private keepApart(a: string, b: string): void {
    const search = this.searches.get(a);
    search?.avoid.add(b);
    this.searches.get(b)?.avoid.add(a);
    if (search?.offer?.players.some((p) => p.user.id === b)) {
      this.dissolve(search.offer);
      this.pair();
    }
  }

  private miss(userId: string): void {
    const count = (this.misses.get(userId)?.count ?? 0) + 1;
    this.misses.set(userId, count < MAX_MISSES ? { count, until: 0 } : { count: 0, until: this.time.now() + MISS_PAUSE_MS });
  }

  // ---------- ending ----------

  private end(userId: string, outcome: SearchOutcome): void {
    const search = this.searches.get(userId);
    if (!search) return;
    if (search.offer) this.dissolve(search.offer);
    this.remove(search, outcome);
    this.pair();
  }

  private endAll(): void {
    for (const search of [...this.searches.values()]) {
      if (search.offer) this.dissolve(search.offer);
      this.remove(search, 'off');
    }
    this.schedule();
  }

  private remove(search: Search, outcome: SearchOutcome): void {
    this.searches.delete(search.user.id);
    this.log('search', outcome, this.time.now() - search.since);
    this.events.notify(hubTopic(search.user.id));
  }

  private finished({ origin, result }: SessionFinishedEvent): void {
    if (origin.kind !== 'external' || origin.source !== MATCHMAKING_SOURCE) return;
    const walkedOut = result.reason === 'abandoned' || result.reason === IDLE_REASON;
    this.log('game', walkedOut ? 'abandoned' : result.kind === 'aborted' ? 'aborted' : 'finished', null);
  }

  private log(kind: 'search', outcome: SearchOutcome, waitMs: number): void;
  private log(kind: 'game', outcome: GameEnding, waitMs: null): void;
  private log(kind: 'search' | 'game', outcome: string, waitMs: number | null): void {
    this.db.insert(matchmakingLog).values({ at: this.time.now(), kind, outcome, waitMs }).run();
    if (waitMs === null) metrics.matchmakingGame(outcome);
    else metrics.matchmakingSearch(outcome, waitMs);
  }
}
