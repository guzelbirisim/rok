import { afterBreak, isProvisional, NEW_PLAYER, PROVISIONAL_SD, RATING_POOLS, type Rated, rateGame, ratingPool } from '@rok/rules';
import {
  type GameRatingsView,
  type PlayerRating,
  type PublicUser,
  type RatingBoard,
  type RatingBoardEntry,
  type RatingPool,
  type RatingValue,
  ratedClock,
  standardConfigSchema,
} from '@rok/shared';
import { and, count, desc, eq, gt, inArray, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import type { EventBus } from '../../platform/events';
import type { SessionFinishedEvent } from '../../sessions/service';
import type { DailyBoards } from '../daily/boards';
import type { GamesService } from '../games/service';
import type { UsersService } from '../users/service';
import { playerRatings, ratingChanges } from './schema';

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
  /** Who belongs to a Discord server's boards. */
  boards: DailyBoards;
}

const shown = ({ rating, sd }: Rated): RatingValue => ({ rating: Math.round(rating), provisional: isProvisional(sd) });

/**
 * Public ratings from rated Classic games (tournament games included): one Glicko rating per speed, updated once
 * when a game ends. Separate from the private estimate (`RatingService`), which also reads computer games.
 */
export class LadderService {
  private readonly db: Db;
  private readonly games: GamesService;
  private readonly users: UsersService;
  private readonly boards: DailyBoards;

  constructor({ db, events, games, users, boards }: LadderDeps) {
    this.db = db;
    this.games = games;
    this.users = users;
    this.boards = boards;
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
    this.rate(gameId, ratingPool(clock), game.white.user.id, game.black.user.id, score, event.endedAt);
  }

  /** Both players' new ratings from their ratings before the game, stored together and only once per game. */
  private rate(gameId: string, pool: RatingPool, white: string, black: string, whiteScore: number, at: number): void {
    this.db.transaction((tx) => {
      if (tx.select().from(ratingChanges).where(eq(ratingChanges.gameId, gameId)).limit(1).get()) return;
      const rows = tx
        .select()
        .from(r)
        .where(and(eq(r.pool, pool), inArray(r.userId, [white, black])))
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
          .onConflictDoUpdate({ target: [r.userId, r.pool], set: values })
          .run();
        tx.insert(ratingChanges)
          .values({
            gameId,
            userId,
            pool,
            ratingBefore: old.rating,
            sdBefore: old.sd,
            ratingAfter: next.rating,
            sdAfter: next.sd,
            at,
          })
          .run();
      }
    });
  }

  /** A player's ratings, one per speed they have a rated game at. */
  player(userId: string): PlayerRating[] {
    const rows = this.db.select().from(r).where(eq(r.userId, userId)).all();
    return RATING_POOLS.flatMap((pool) => {
      const row = rows.find((x) => x.pool === pool);
      if (!row) return [];
      const history = this.db
        .select({ rating: ratingChanges.ratingAfter })
        .from(ratingChanges)
        .where(and(eq(ratingChanges.userId, userId), eq(ratingChanges.pool, pool)))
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

  /** Ratings at one speed by user id; players without a rated game there get the starting rating. */
  current(userIds: readonly string[], pool: RatingPool): Record<string, RatingValue> {
    const rows = this.db
      .select()
      .from(r)
      .where(and(eq(r.pool, pool), inArray(r.userId, [...userIds])))
      .all();
    return Object.fromEntries(userIds.map((id) => [id, shown(rows.find((row) => row.userId === id) ?? NEW_PLAYER)]));
  }

  /** What a stored game did to both ratings, or null when it wasn't rated. */
  game(gameId: string): GameRatingsView | null {
    const changes = this.db.select().from(ratingChanges).where(eq(ratingChanges.gameId, gameId)).all();
    const game = changes.length > 0 ? this.games.get(gameId) : null;
    if (game?.white.kind !== 'user' || game.black.kind !== 'user') return null;
    const changeOf = (userId: string) => {
      const c = changes.find((x) => x.userId === userId)!;
      return {
        before: shown({ rating: c.ratingBefore, sd: c.sdBefore }),
        after: shown({ rating: c.ratingAfter, sd: c.sdAfter }),
      };
    };
    return { pool: changes[0]!.pool, white: changeOf(game.white.user.id), black: changeOf(game.black.user.id) };
  }

  /** The best at one speed, in the viewer's Discord server or everywhere. */
  board(viewer: PublicUser, scope: 'guild' | 'global', pool: RatingPool): RatingBoard {
    const guildId = this.boards.scopeGuild(viewer, scope);
    const inScope = and(eq(r.pool, pool), guildId ? inArray(r.userId, this.boards.membersOf(guildId)) : undefined);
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
