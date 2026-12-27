import { afterBreak, isProvisional, NEW_PLAYER, PROVISIONAL_SD, RATING_POOLS, type Rated, rateGame, ratingPool } from '@rok/rules';
import {
  type Color,
  type GameRatingsView,
  type PlayerRating,
  type PublicUser,
  type RatingBoard,
  type RatingBoardEntry,
  type RatingChange,
  type RatingPool,
  type RatingValue,
  ratedClock,
  standardConfigSchema,
} from '@rok/shared';
import { and, count, desc, eq, gt, inArray, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import type { EventBus } from '../../platform/events';
import type { RoomService } from '../../platform/rooms';
import type { SessionFinishedEvent } from '../../sessions/service';
import type { GamesService } from '../games/service';
import type { UsersService } from '../users/service';
import { EVERYWHERE, playerRatings, ratingChanges } from './schema';

const DAY_MS = 24 * 60 * 60_000;
/** Games before both sides have moved (a no-show in a tournament) say nothing about strength. */
const MIN_PLIES = 2;
/** Points on a profile's rating graph. */
const HISTORY = 50;
const BOARD_ROWS = 50;

type RatingRow = typeof playerRatings.$inferSelect;
const r = playerRatings;

export interface LadderDeps {
  db: Db;
  events: EventBus;
  games: GamesService;
  users: UsersService;
  /** Which Discord server a viewer is in. */
  rooms: RoomService;
}

const shown = ({ rating, sd }: Rated): RatingValue => ({ rating: Math.round(rating), provisional: isProvisional(sd) });

/**
 * Public ratings from rated Classic games (tournament games included): one Glicko rating per speed, overall and in
 * every Discord server they play in, updated once when a game ends. Separate from the private estimate (`RatingService`), which also reads computer games.
 */
export class LadderService {
  private readonly db: Db;
  private readonly games: GamesService;
  private readonly users: UsersService;
  private readonly rooms: RoomService;

  constructor({ db, events, games, users, rooms }: LadderDeps) {
    this.db = db;
    this.games = games;
    this.users = users;
    this.rooms = rooms;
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
    this.db.transaction((tx) => {
      if (tx.select().from(ratingChanges).where(eq(ratingChanges.gameId, gameId)).limit(1).get()) return;
      for (const serverId of guildId ? [EVERYWHERE, guildId] : [EVERYWHERE])
        this.rate(tx, { gameId, serverId, pool: ratingPool(clock), at: event.endedAt }, white.user.id, black.user.id, score);
    });
  }

  /** Both players' new ratings in one place, from their ratings there before the game. */
  private rate(
    tx: Pick<Db, 'select' | 'insert'>,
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
      return row ? afterBreak(row, (at - row.updatedAt) / DAY_MS) : NEW_PLAYER;
    };
    for (const [userId, opponent, score] of [
      [white, black, whiteScore],
      [black, white, 1 - whiteScore],
    ] as const) {
      const old = before(userId);
      const next = rateGame(old, before(opponent), score);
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
          at,
        })
        .run();
    }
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

  /** Ratings by user id in a Discord server (null: overall); players without a rated game there get the starting rating. */
  current(userIds: readonly string[], pool: RatingPool, guildId: string | null): Record<string, RatingValue> {
    const rows = this.db
      .select()
      .from(r)
      .where(and(eq(r.serverId, guildId ?? EVERYWHERE), eq(r.pool, pool), inArray(r.userId, [...userIds])))
      .all();
    return Object.fromEntries(userIds.map((id) => [id, shown(rows.find((row) => row.userId === id) ?? NEW_PLAYER)]));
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
    return {
      pool: changes[0]!.pool,
      overall: both(changes.filter((c) => c.serverId === EVERYWHERE)),
      server: server.length > 0 ? both(server) : null,
    };
  }

  /** The best at one speed: by the ratings of the viewer's Discord server, or the overall ones. */
  board(viewer: PublicUser, scope: 'guild' | 'global', pool: RatingPool): RatingBoard {
    const inScope = and(eq(r.serverId, this.serverOf(viewer, scope)), eq(r.pool, pool));
    // Settled ratings first; a lucky first game is no first place.
    const settling = sql<number>`(${r.sd} > ${PROVISIONAL_SD})`;
    const rows = this.db.select().from(r).where(inScope).orderBy(settling, desc(r.rating), r.userId).limit(BOARD_ROWS).all();
    const users = this.users.getMany(rows.map((row) => row.userId));
    const entries = rows.flatMap((row, i) => {
      const user = users.get(row.userId);
      return user ? [this.entry(row, user, i + 1)] : [];
    });
    const mine = this.db
      .select()
      .from(r)
      .where(and(inScope, eq(r.userId, viewer.id)))
      .get();
    const listed = entries.find((e) => e.user.id === viewer.id);
    return { entries, me: listed ?? (mine ? this.entry(mine, viewer, this.rankOf(mine, inScope)) : null) };
  }

  private entry(row: RatingRow, user: PublicUser, rank: number): RatingBoardEntry {
    const value = shown(row);
    return { ...value, rank: value.provisional ? null : rank, user, games: row.wins + row.draws + row.losses };
  }

  private rankOf(row: RatingRow, inScope: SQL | undefined): number {
    const ahead = or(gt(r.rating, row.rating), and(eq(r.rating, row.rating), sql`${r.userId} < ${row.userId}`));
    const [result] = this.db
      .select({ n: count() })
      .from(r)
      .where(and(inScope, sql`${r.sd} <= ${PROVISIONAL_SD}`, ahead))
      .all();
    return (result?.n ?? 0) + 1;
  }
}
