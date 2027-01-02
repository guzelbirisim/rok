import {
  afterBreak,
  isProvisional,
  NEW_PLAYER,
  PROVISIONAL_SD,
  RATING_POOLS,
  type Rated,
  rateGame,
  ratingPool,
  ratingTier,
  repeatWeight,
} from '@rok/rules';
import {
  BOARD_MIN_OPPONENTS,
  type Color,
  type GameRatingsView,
  type PlayerRating,
  type PublicUser,
  type RatingBoard,
  type RatingBoardEntry,
  type RatingChange,
  type RatingPoint,
  type RatingPool,
  type RatingValue,
  ratedClock,
  START_LEVELS,
  standardConfigSchema,
} from '@rok/shared';
import { and, count, desc, eq, gt, gte, inArray, lt, lte, max, ne, notInArray, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { Db } from '../../db/client';
import type { EventBus } from '../../platform/events';
import type { RoomService } from '../../platform/rooms';
import type { SessionFinishedEvent } from '../../sessions/service';
import type { GamesService } from '../games/service';
import type { SafetyService } from '../safety/service';
import type { UsersService } from '../users/service';
import { EVERYWHERE, playerRatings, ratingChanges } from './schema';

const DAY_MS = 24 * 60 * 60_000;
/** Games before both sides have moved (a no-show in a tournament) say nothing about strength. */
const MIN_PLIES = 2;
/** Points on a profile's rating graph. */
const HISTORY = 50;
/** Points on the big one, opened from a profile. */
const LONG_HISTORY = 500;
const BOARD_ROWS = 50;

type RatingRow = typeof playerRatings.$inferSelect;
const r = playerRatings;
const theirs = alias(ratingChanges, 'theirs');

export interface LadderDeps {
  db: Db;
  events: EventBus;
  games: GamesService;
  users: UsersService;
  /** Which Discord server a viewer is in. */
  rooms: RoomService;
  safety: SafetyService;
}

const shown = ({ rating, sd }: Rated): RatingValue => ({ rating: Math.round(rating), provisional: isProvisional(sd) });

/**
 * Public ratings from rated Classic games (tournament games included): one Glicko rating per speed, overall and in
 * every Discord server they play in, updated once when a game ends. Separate from the private estimate (`RatingService`), which also reads computer games.
 *
 * The overall ratings compare strangers, so they're harder to farm: the same two people count less and less over a
 * day, and a place on the Everyone board takes BOARD_MIN_OPPONENTS different opponents. A server's own ratings stay
 * as simple as the friends in it.
 */
export class LadderService {
  private readonly db: Db;
  private readonly games: GamesService;
  private readonly users: UsersService;
  private readonly rooms: RoomService;
  private readonly safety: SafetyService;

  constructor({ db, events, games, users, rooms, safety }: LadderDeps) {
    this.db = db;
    this.games = games;
    this.users = users;
    this.rooms = rooms;
    this.safety = safety;
    events.on('session.finished', (e) => this.finished(e));
  }

  private finished(event: SessionFinishedEvent): void {
    const gameId = event.gameIds[0];
    if (event.mode !== 'standard' || !gameId) return;
    const config = standardConfigSchema.safeParse(event.config).data;
    const clock = config && ratedClock(config);
    if (!clock) return;
    const game = this.games.get(gameId);
    if (!game?.result || game.moves.length < MIN_PLIES) return;
    if (game.white.kind !== 'user' || game.black.kind !== 'user' || game.white.user.id === game.black.user.id) return;
    const score = game.result === '1-0' ? 1 : game.result === '0-1' ? 0 : 0.5;
    const { white, black, guildId } = game;
    // Whoever is suspended for cheating must not move an honest player's rating either way.
    if ([white, black].some((p) => this.safety.suspension(p.user.id))) return;
    this.db.transaction((tx) => {
      if (tx.select().from(ratingChanges).where(eq(ratingChanges.gameId, gameId)).limit(1).get()) return;
      for (const serverId of guildId ? [EVERYWHERE, guildId] : [EVERYWHERE])
        this.rate(tx, { gameId, serverId, pool: ratingPool(clock), at: event.endedAt }, white.user.id, black.user.id, score);
    });
  }

  /** Both players' new ratings in one place, from their ratings there before the game. */
  private rate(
    tx: Pick<Db, 'select' | 'insert' | '$count'>,
    game: { gameId: string; serverId: string; pool: RatingPool; at: number },
    white: string,
    black: string,
    whiteScore: number,
  ): void {
    const { gameId, serverId, pool, at } = game;
    const rows = tx
      .select()
      .from(r)
      .where(and(eq(r.serverId, serverId), eq(r.pool, pool), inArray(r.userId, [white, black])))
      .all();
    const rowOf = (userId: string) => rows.find((row) => row.userId === userId);
    const before = (userId: string) => {
      const row = rowOf(userId);
      return row ? afterBreak(row, (at - row.updatedAt) / DAY_MS) : this.newcomer(userId);
    };
    // Their rated games against each other here before this one: all at this speed, and today's at any speed.
    const between = (more: SQL) =>
      tx
        .select({ n: count() })
        .from(ratingChanges)
        .innerJoin(theirs, and(eq(theirs.gameId, ratingChanges.gameId), eq(theirs.serverId, ratingChanges.serverId)))
        .where(and(eq(ratingChanges.userId, white), eq(theirs.userId, black), eq(ratingChanges.serverId, serverId), more))
        .get()?.n ?? 0;
    const firstMeeting = between(eq(ratingChanges.pool, pool)) === 0;
    const weight = serverId === EVERYWHERE ? repeatWeight(between(gte(ratingChanges.at, at - (at % DAY_MS)))) : 1;
    for (const [userId, opponent, score] of [
      [white, black, whiteScore],
      [black, white, 1 - whiteScore],
    ] as const) {
      const old = before(userId);
      const next = rateGame(old, before(opponent), score, weight);
      const row = rowOf(userId);
      const values: RatingRow = {
        userId,
        serverId,
        pool,
        ...next,
        wins: (row?.wins ?? 0) + (score === 1 ? 1 : 0),
        draws: (row?.draws ?? 0) + (score === 0.5 ? 1 : 0),
        losses: (row?.losses ?? 0) + (score === 0 ? 1 : 0),
        peak: isProvisional(next.sd) ? (row?.peak ?? null) : Math.max(row?.peak ?? 0, next.rating),
        opponents: (row?.opponents ?? 0) + (firstMeeting ? 1 : 0),
        updatedAt: at,
      };
      tx.insert(r)
        .values(values)
        .onConflictDoUpdate({ target: [r.userId, r.serverId, r.pool], set: values })
        .run();
      tx.insert(ratingChanges)
        .values({
          gameId,
          userId,
          serverId,
          pool,
          ratingBefore: old.rating,
          sdBefore: old.sd,
          ratingAfter: next.rating,
          sdAfter: next.sd,
          weight,
          at,
        })
        .run();
    }
  }

  /** Where someone without a rating at a speed starts: the level they picked, else NEW_PLAYER. */
  private newcomer(userId: string): Rated {
    const level = this.users.prefs(userId).startLevel;
    return level ? { ...NEW_PLAYER, rating: START_LEVELS[level] } : NEW_PLAYER;
  }

  /** Has played a rated game, so the level they start at is settled. */
  isRated(userId: string): boolean {
    return (
      this.db
        .select({ id: r.userId })
        .from(r)
        .where(and(eq(r.userId, userId), eq(r.serverId, EVERYWHERE)))
        .limit(1)
        .get() !== undefined
    );
  }

  /** The `serverId` a viewer asks about: the Discord server they are in, or everywhere. */
  private serverOf(viewer: PublicUser, scope: 'guild' | 'global'): string {
    return this.rooms.scopeGuild(viewer.id, scope) ?? EVERYWHERE;
  }

  /** A player's ratings overall or in the viewer's Discord server, one per speed they have a rated game at. */
  player(viewer: PublicUser | null, userId: string, scope: 'guild' | 'global'): PlayerRating[] {
    const serverId = viewer ? this.serverOf(viewer, scope) : EVERYWHERE;
    const rows = this.db
      .select()
      .from(r)
      .where(and(eq(r.userId, userId), eq(r.serverId, serverId)))
      .all();
    return RATING_POOLS.flatMap((pool) => {
      const row = rows.find((x) => x.pool === pool);
      if (!row) return [];
      const history = this.db
        .select({ rating: ratingChanges.ratingAfter })
        .from(ratingChanges)
        .where(and(eq(ratingChanges.userId, userId), eq(ratingChanges.serverId, serverId), eq(ratingChanges.pool, pool)))
        .orderBy(desc(ratingChanges.at))
        .limit(HISTORY)
        .all()
        .map((h) => Math.round(h.rating))
        .reverse();
      const { wins, draws, losses } = row;
      const peak = row.peak === null ? null : Math.round(row.peak);
      return [{ pool, ...shown(row), games: wins + draws + losses, wins, draws, losses, peak, history }];
    });
  }

  /** The latest rated games at one speed with what each did, oldest first. */
  history(viewer: PublicUser | null, userId: string, scope: 'guild' | 'global', pool: RatingPool): RatingPoint[] {
    const serverId = viewer ? this.serverOf(viewer, scope) : EVERYWHERE;
    const mine = ratingChanges;
    const rows = this.db
      .select({ gameId: mine.gameId, at: mine.at, before: mine.ratingBefore, after: mine.ratingAfter, opponentId: theirs.userId })
      .from(mine)
      .leftJoin(theirs, and(eq(theirs.gameId, mine.gameId), eq(theirs.serverId, mine.serverId), ne(theirs.userId, mine.userId)))
      .where(and(eq(mine.userId, userId), eq(mine.serverId, serverId), eq(mine.pool, pool)))
      .orderBy(desc(mine.at))
      .limit(LONG_HISTORY)
      .all()
      .reverse();
    const users = this.users.getMany([...new Set(rows.flatMap((h) => h.opponentId ?? []))]);
    return rows.map(({ gameId, at, before, after, opponentId }) => ({
      gameId,
      at,
      rating: Math.round(after),
      change: Math.round(after) - Math.round(before),
      opponent: (opponentId && users.get(opponentId)) || null,
    }));
  }

  /** Whether a change took a settled overall rating to a tier it had never reached at that speed. */
  private reachedTier(c: typeof ratingChanges.$inferSelect): boolean {
    // The game that settles a rating can be a loss: nothing to celebrate.
    if (isProvisional(c.sdAfter) || c.ratingAfter <= c.ratingBefore) return false;
    const best = this.db
      .select({ rating: max(ratingChanges.ratingAfter) })
      .from(ratingChanges)
      .where(
        and(
          eq(ratingChanges.userId, c.userId),
          eq(ratingChanges.serverId, EVERYWHERE),
          eq(ratingChanges.pool, c.pool),
          lt(ratingChanges.at, c.at),
          lte(ratingChanges.sdAfter, PROVISIONAL_SD),
        ),
      )
      .get()?.rating;
    const tier = ratingTier(Math.round(c.ratingAfter));
    return best == null || (Math.round(c.ratingAfter) > Math.round(best) && ratingTier(Math.round(best)) !== tier);
  }

  /** Ratings by user id in a Discord server (null: overall); players without a rated game there get where they start. */
  current(userIds: readonly string[], pool: RatingPool, guildId: string | null): Record<string, RatingValue> {
    const rows = this.db
      .select()
      .from(r)
      .where(and(eq(r.serverId, guildId ?? EVERYWHERE), eq(r.pool, pool), inArray(r.userId, [...userIds])))
      .all();
    return Object.fromEntries(userIds.map((id) => [id, shown(rows.find((row) => row.userId === id) ?? this.newcomer(id))]));
  }

  /** What a stored game did to both ratings, or null when it wasn't rated. */
  game(gameId: string): GameRatingsView | null {
    const changes = this.db.select().from(ratingChanges).where(eq(ratingChanges.gameId, gameId)).all();
    const game = changes.length > 0 ? this.games.get(gameId) : null;
    if (game?.white.kind !== 'user' || game.black.kind !== 'user') return null;
    const { white, black } = game;
    const changeOf = (rows: typeof changes, userId: string): RatingChange => {
      const c = rows.find((x) => x.userId === userId)!;
      return {
        before: shown({ rating: c.ratingBefore, sd: c.sdBefore }),
        after: shown({ rating: c.ratingAfter, sd: c.sdAfter }),
      };
    };
    const both = (rows: typeof changes): Record<Color, RatingChange> => ({
      white: changeOf(rows, white.user.id),
      black: changeOf(rows, black.user.id),
    });
    const server = changes.filter((c) => c.serverId !== EVERYWHERE);
    const overall = changes.filter((c) => c.serverId === EVERYWHERE);
    return {
      pool: changes[0]!.pool,
      overall: both(overall),
      weight: overall[0]!.weight,
      newTier: {
        white: this.reachedTier(overall.find((c) => c.userId === white.user.id)!),
        black: this.reachedTier(overall.find((c) => c.userId === black.user.id)!),
      },
      server: server.length > 0 ? both(server) : null,
    };
  }

  /** The best at one speed: by the ratings of the viewer's Discord server, or the overall ones. */
  board(viewer: PublicUser, scope: 'guild' | 'global', pool: RatingPool): RatingBoard {
    const serverId = this.serverOf(viewer, scope);
    const everyone = serverId === EVERYWHERE;
    const hidden = this.users.hiddenFromBoards();
    const off = new Set(everyone ? [...hidden, ...this.safety.suspended().map((s) => s.user.id)] : hidden);
    const minOpponents = everyone ? BOARD_MIN_OPPONENTS : 0;
    const where = and(eq(r.serverId, serverId), eq(r.pool, pool));
    const inScope = and(where, notInArray(r.userId, [...off]));
    // Places first: a lucky first game, or a rating made against one friend, is no first place.
    const placed = sql<boolean>`(${r.sd} <= ${PROVISIONAL_SD} and ${r.opponents} >= ${minOpponents})`;
    const rows = this.db.select().from(r).where(inScope).orderBy(desc(placed), desc(r.rating), r.userId).limit(BOARD_ROWS).all();
    const users = this.users.getMany(rows.map((row) => row.userId));
    const hasPlace = (row: RatingRow) => !isProvisional(row.sd) && row.opponents >= minOpponents && !off.has(row.userId);
    const entries = rows.flatMap((row, i) => {
      const user = users.get(row.userId);
      return user ? [this.entry(row, user, hasPlace(row) ? i + 1 : null)] : [];
    });
    const listed = entries.find((e) => e.user.id === viewer.id);
    if (listed) return { entries, me: listed };
    const mine = this.db
      .select()
      .from(r)
      .where(and(where, eq(r.userId, viewer.id)))
      .get();
    return { entries, me: mine ? this.entry(mine, viewer, hasPlace(mine) ? this.rankOf(mine, and(inScope, placed)) : null) : null };
  }

  /** The viewer and `friends` by Everyone rating at one speed. A place among friends needs no minimum of opponents. */
  friendsBoard(viewer: PublicUser, friends: readonly PublicUser[], pool: RatingPool): RatingBoard {
    const hidden = new Set(this.users.hiddenFromBoards());
    const people = new Map([viewer, ...friends.filter((f) => !hidden.has(f.id))].map((u) => [u.id, u]));
    const rows = this.db
      .select()
      .from(r)
      .where(and(eq(r.serverId, EVERYWHERE), eq(r.pool, pool), inArray(r.userId, [...people.keys()])))
      .all()
      .sort((a, b) => Number(isProvisional(a.sd)) - Number(isProvisional(b.sd)) || b.rating - a.rating);
    const entries = rows.map((row, i) => this.entry(row, people.get(row.userId)!, isProvisional(row.sd) ? null : i + 1));
    return { entries, me: entries.find((e) => e.user.id === viewer.id) ?? null };
  }

  private entry(row: RatingRow, user: PublicUser, rank: number | null): RatingBoardEntry {
    return { ...shown(row), rank, opponents: row.opponents, user, games: row.wins + row.draws + row.losses };
  }

  private rankOf(row: RatingRow, placed: SQL | undefined): number {
    const ahead = or(gt(r.rating, row.rating), and(eq(r.rating, row.rating), sql`${r.userId} < ${row.userId}`));
    const result = this.db.select({ n: count() }).from(r).where(and(placed, ahead)).get();
    return (result?.n ?? 0) + 1;
  }
}
