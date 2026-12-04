import { nextPuzzleLevel, puzzleScore } from '@rok/rules';
import type {
  LibraryPuzzle,
  PuzzleNextView,
  PuzzleProfileView,
  PuzzleResultInput,
  PuzzleResultView,
  PuzzleTheme,
  PuzzleView,
} from '@rok/shared';
import { TRPCError } from '@trpc/server';
import { and, count, eq, gte } from 'drizzle-orm';
import type { Db } from '../../db/client';
import type { LearnProfile, LearnService } from '../learn/service';
import { PuzzleIndex, pickNear, readLibraryFile } from './library';
import { pickPlacement } from './placement';
import { puzzleSeen } from './schema';

/** Puzzles made from a player's own games (the coach module stores them). */
export interface OwnPuzzles {
  /** The player's next unseen own-game puzzle for `theme` (any theme for `mix`), or null. */
  nextOwn(userId: string, theme: PuzzleTheme, seen: ReadonlySet<string>): PuzzleView | null;
  /** One of the player's own-game puzzles by id, or null (not theirs, or unknown). */
  ownPuzzle(userId: string, id: string): PuzzleView | null;
}

export interface PuzzlesServiceDeps {
  db: Db;
  learn: LearnService;
  /** Own-game puzzles; the coach provides them. */
  own?: () => OwnPuzzles | null;
  /** The library; read from the committed file on first use by default. */
  library?: () => readonly LibraryPuzzle[];
  random?: () => number;
  now?: () => number;
}

const profileView = (p: LearnProfile): PuzzleProfileView => ({
  level: p.puzzleLevel,
  played: p.puzzlesPlayed,
  streak: p.puzzleStreak,
  best: p.bestPuzzleStreak,
});

/**
 * Rated puzzles (spec, Puzzle library): one unseen puzzle at a time near the player's level, Elo updates
 * on the result, and `pick` for checkpoints, placement and opening traps. Own-game puzzles come first.
 */
export class PuzzlesService {
  private readonly db: Db;
  private readonly learn: LearnService;
  private readonly own: () => OwnPuzzles | null;
  private readonly load: () => readonly LibraryPuzzle[];
  private readonly random: () => number;
  private readonly now: () => number;
  private loaded: PuzzleIndex | null = null;

  constructor(deps: PuzzlesServiceDeps) {
    this.db = deps.db;
    this.learn = deps.learn;
    this.own = deps.own ?? (() => null);
    this.load = deps.library ?? (() => readLibraryFile());
    this.random = deps.random ?? Math.random;
    this.now = deps.now ?? Date.now;
  }

  /** Loaded lazily on the first puzzle request, then kept in memory. */
  private get index(): PuzzleIndex {
    this.loaded ??= new PuzzleIndex(this.load());
    return this.loaded;
  }

  next(userId: string, theme: PuzzleTheme): PuzzleNextView {
    const profile = this.learn.profile(userId);
    const seen = this.seenIds(userId);
    const own = this.own()?.nextOwn(userId, theme, seen) ?? null;
    if (own) return { puzzle: own, profile: profileView(profile) };
    const found = pickNear(this.index, theme, profile.puzzleLevel, seen, this.random);
    return { puzzle: found ? { ...found, rated: true, fromGame: null } : null, profile: profileView(profile) };
  }

  /**
   * Stores a finished puzzle once. Library puzzles move the level by Elo (decision 10); own-game puzzles and
   * repeats never do. A wrong move ends the streak, a solve adds to it, a solve with a hint keeps it.
   */
  result(userId: string, input: PuzzleResultInput): PuzzleResultView {
    const library = this.index.byId.get(input.id) ?? null;
    const puzzle = library ?? this.own()?.ownPuzzle(userId, input.id) ?? null;
    if (!puzzle) throw new TRPCError({ code: 'NOT_FOUND', message: 'That puzzle does not exist.' });
    const profile = this.learn.profile(userId);
    const inserted = this.db
      .insert(puzzleSeen)
      .values({ userId, puzzleId: input.id, outcome: input.outcome, at: this.now() })
      .onConflictDoNothing()
      .run();
    if (inserted.changes === 0) return { profile: profileView(profile), delta: 0 };

    const rated = library !== null;
    const { level, delta } = rated
      ? nextPuzzleLevel(profile.puzzleLevel, library.rating, puzzleScore(input.outcome), profile.puzzlesPlayed)
      : { level: profile.puzzleLevel, delta: 0 };
    const streak = input.outcome === 'failed' ? 0 : input.outcome === 'solved' ? profile.puzzleStreak + 1 : profile.puzzleStreak;
    const next: LearnProfile = {
      ...profile,
      puzzleLevel: level,
      puzzlesPlayed: profile.puzzlesPlayed + 1,
      puzzleStreak: streak,
      bestPuzzleStreak: Math.max(profile.bestPuzzleStreak, streak),
    };
    this.learn.updateProfile(userId, next);
    return { profile: profileView(next), delta };
  }

  /**
   * Up to `n` different library puzzles with any of `themes`, rated within `band` (inclusive), in random order.
   * For checkpoints, the placement check and opening traps; never changes a rating.
   */
  pick(themes: readonly string[], band: { min: number; max: number }, n: number, random: () => number = this.random): LibraryPuzzle[] {
    const pool = new Map<string, LibraryPuzzle>();
    for (const theme of themes) for (const p of this.index.range(theme, band.min, band.max)) pool.set(p.id, p);
    const list = [...pool.values()];
    const out: LibraryPuzzle[] = [];
    while (out.length < n && list.length > 0) out.push(list.splice(Math.floor(random() * list.length), 1)[0]!);
    return out;
  }

  /** The six placement-check puzzles (one per school checkpoint plus a mate in 2), in a fresh random draw. */
  placement(): LibraryPuzzle[] {
    return pickPlacement((themes, band, n, random) => this.pick(themes, band, n, random), this.random);
  }

  /** Puzzles the player finished since `since` (ms), any outcome; the weekly plan counts them. */
  finishedSince(userId: string, since: number): number {
    const row = this.db
      .select({ n: count() })
      .from(puzzleSeen)
      .where(and(eq(puzzleSeen.userId, userId), gte(puzzleSeen.at, since)))
      .get();
    return row?.n ?? 0;
  }

  /** Ids of every puzzle the player finished. */
  seenIds(userId: string): Set<string> {
    const rows = this.db.select({ id: puzzleSeen.puzzleId }).from(puzzleSeen).where(eq(puzzleSeen.userId, userId)).all();
    return new Set(rows.map((r) => r.id));
  }
}
