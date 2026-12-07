import {
  BOT_ANCHORS,
  estimateRating,
  RATING_WINDOW,
  type Rated,
  type RatedGame,
  ratingPrior,
  START_FEN,
  summarizeRating,
} from '@rok/rules';
import type { Color, GameMeta, GameOrigin, GameResult, PlayerInfo, RatingEstimateView } from '@rok/shared';
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { gameParticipants, games } from '../../db/schema';
import type { LearnService } from '../learn/service';

export interface RatingServiceDeps {
  db: Db;
  learn: LearnService;
}

/** Recent games read per player; enough for the window even with many skipped ones. */
const SCAN = 200;
/** Friends whose own estimate is worked out per request, most recent first. */
const MAX_FRIENDS = 20;
/** Shorter games (accidental starts, early resigns) say nothing about strength. */
const MIN_PLIES = 10;

interface GameRow {
  white: PlayerInfo;
  black: PlayerInfo;
  origin: GameOrigin;
  result: GameResult | null;
  initialFen: string;
  moves: string;
  meta: GameMeta | null;
}

function sideOf(userId: string, game: Pick<GameRow, 'white' | 'black'>): Color | null {
  const is = (p: PlayerInfo) => p.kind === 'user' && p.user.id === userId;
  return is(game.white) ? 'white' : is(game.black) ? 'black' : null;
}

/**
 * How much a game counts for `side`: 1 clean, ½ with 1-2 hints, 0 with more hints or a takeback by
 * either side. Computer games saved before help was recorded count ½ (hints and takebacks are on by
 * default there); older live games count fully (a takeback needs the friend's OK, and is rare).
 */
export function helpWeight(game: Pick<GameRow, 'origin' | 'meta'>, side: Color): number {
  const assists = game.meta?.assists;
  if (!assists) return game.origin === 'computer' ? 0.5 : 1;
  if ((assists.white?.takebacks ?? 0) > 0 || (assists.black?.takebacks ?? 0) > 0) return 0;
  const hints = assists[side]?.hints ?? 0;
  return hints === 0 ? 1 : hints <= 2 ? 0.5 : 0;
}

const scoreFor = (result: GameResult, side: Color) => (result === '1/2-1/2' ? 0.5 : (result === '1-0') === (side === 'white') ? 1 : 0);

/** A game the estimate may use: standard chess from the start, finished, long enough, with the player on a side. */
interface Countable {
  side: Color;
  score: number;
  weight: number;
  opponent: PlayerInfo;
}

function countable(userId: string, game: GameRow): Countable | null {
  const side = sideOf(userId, game);
  if (!side || !game.result || game.initialFen !== START_FEN || game.moves.split(' ').length < MIN_PLIES) return null;
  return { side, score: scoreFor(game.result, side), weight: helpWeight(game, side), opponent: side === 'white' ? game.black : game.white };
}

/**
 * The estimated rating (issue #26, .tmp/previews/EloDesign/method.md): games against the computer
 * levels, whose measured strengths anchor the scale, and against friends who have an estimate of their
 * own from computer games. Worked out on each request from stored games, so nothing is persisted.
 */
export class RatingService {
  private readonly db: Db;
  private readonly learn: LearnService;

  constructor(deps: RatingServiceDeps) {
    this.db = deps.db;
    this.learn = deps.learn;
  }

  /** The player's own estimate. Only ever for the caller: the router never takes another id. */
  estimate(userId: string): RatingEstimateView {
    const friendIds: string[] = [];
    const picked: Countable[] = [];
    let skipped = 0;
    for (const game of this.recentGames(userId, ['computer', 'live'])) {
      const c = countable(userId, game);
      if (!c) continue;
      if (c.weight === 0) {
        skipped++;
        continue;
      }
      if (c.opponent.kind === 'user') {
        if (!friendIds.includes(c.opponent.user.id)) {
          if (friendIds.length >= MAX_FRIENDS) continue;
          friendIds.push(c.opponent.user.id);
        }
      } else if (c.opponent.kind !== 'ai') continue;
      picked.push(c);
      // Help-skipped games are counted only up to the oldest game in the window.
      if (picked.length === RATING_WINDOW) break;
    }

    const friends = new Map(friendIds.map((id) => [id, this.anchoredEstimate(id)]));
    const rated: RatedGame[] = [];
    for (const c of picked) {
      const opponent =
        c.opponent.kind === 'ai' ? BOT_ANCHORS[c.opponent.level] : c.opponent.kind === 'user' ? friends.get(c.opponent.user.id) : null;
      // A friend without computer games tells nothing about the scale.
      if (opponent) rated.push({ score: c.score, weight: c.weight, opponent });
    }
    return { ...summarizeRating(rated.reverse(), this.prior(userId)), skipped };
  }

  /** A friend's estimate from their own computer games only (one level deep, no loop through friends of friends). */
  private anchoredEstimate(userId: string): Rated | null {
    const rated: RatedGame[] = [];
    for (const game of this.recentGames(userId, ['computer'])) {
      const c = countable(userId, game);
      const anchor = c && c.weight > 0 && c.opponent.kind === 'ai' ? BOT_ANCHORS[c.opponent.level] : undefined;
      if (!c || !anchor) continue;
      rated.push({ score: c.score, weight: c.weight, opponent: anchor });
      if (rated.length === RATING_WINDOW) break;
    }
    return rated.length > 0 ? estimateRating(rated, this.prior(userId)) : null;
  }

  private prior(userId: string): Rated {
    const { puzzleLevel, puzzlesPlayed } = this.learn.profile(userId);
    return ratingPrior(puzzleLevel, puzzlesPlayed);
  }

  /** The player's latest finished standard games of these origins, newest first. */
  private recentGames(userId: string, origins: GameOrigin[]): GameRow[] {
    return this.db
      .select({
        white: games.white,
        black: games.black,
        origin: games.origin,
        result: games.result,
        initialFen: games.initialFen,
        moves: games.moves,
        meta: games.meta,
      })
      .from(gameParticipants)
      .innerJoin(games, eq(games.id, gameParticipants.gameId))
      .where(and(eq(gameParticipants.userId, userId), eq(games.mode, 'standard'), inArray(games.origin, origins), isNotNull(games.result)))
      .orderBy(desc(gameParticipants.endedAt))
      .limit(SCAN)
      .all();
  }
}
