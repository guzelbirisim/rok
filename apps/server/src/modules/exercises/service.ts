import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  type CountingItem,
  EXERCISES_PER_LEVEL,
  type ExerciseSet,
  type ExercisesNextInput,
  type MasterGame,
  type ThreatItem,
  type VisualizeItem,
} from '@rok/shared';
import { TRPCError } from '@trpc/server';
import { COUNTING_FILE, GAMES_FILE, THREATS_FILE } from './content/files';
import { PIECES } from './content/pieces';
import { STRUCTURES } from './content/structures';
import { visualizeItem } from './visualize';

/** Guess the move needs at least this many guessable moves in a game. */
export const MIN_GUESS_PLIES = 5;
/** Visualization: 5 sequences of two questions make the level's 10. */
const VISUALIZE_SEQUENCES = EXERCISES_PER_LEVEL / 2;

export interface ExerciseContent {
  games: MasterGame[];
  counting: CountingItem[];
  threats: ThreatItem[];
}

/** Reads the committed data files (see scripts/learn/build-games.ts and build-exercises.ts). */
export function loadExerciseContent(): ExerciseContent {
  // Our own build output, validated by content.test.ts, so the shapes are trusted here.
  const games: { games: MasterGame[] } = JSON.parse(gunzipSync(fs.readFileSync(GAMES_FILE)).toString('utf8'));
  const counting: { items: CountingItem[] } = JSON.parse(fs.readFileSync(COUNTING_FILE, 'utf8'));
  const threats: { items: ThreatItem[] } = JSON.parse(fs.readFileSync(THREATS_FILE, 'utf8'));
  return { games: games.games, counting: counting.items, threats: threats.items };
}

export interface ExercisesServiceDeps {
  /** Returns a number in [0, 1); tests pass a seeded one. */
  random?: () => number;
  /** Content source; read lazily on the first request. */
  load?: () => ExerciseContent;
}

/**
 * Serves exercise sets for the six Calculation and Strategy skills (`learn.exercises.*`). Grading happens in
 * the browser and results go through `learn.record` (spec decision 9), so this module has no tables.
 */
export class ExercisesService {
  private readonly random: () => number;
  private readonly load: () => ExerciseContent;
  private content: ExerciseContent | null = null;

  constructor(deps: ExercisesServiceDeps = {}) {
    this.random = deps.random ?? Math.random;
    this.load = deps.load ?? loadExerciseContent;
  }

  private get data(): ExerciseContent {
    this.content ??= this.load();
    return this.content;
  }

  next({ skill, level }: ExercisesNextInput): ExerciseSet {
    switch (skill) {
      case 'visualize':
        return { skill, level, items: this.visualize(level) };
      case 'counting':
        return { skill, level, items: this.pick(this.data.counting.filter((c) => c.level === level)) };
      case 'threats':
        return { skill, level, items: this.pick(this.data.threats.filter((t) => t.level === level)) };
      case 'guess': {
        const games = this.data.games.filter((g) => g.level === level && g.guess.length >= MIN_GUESS_PLIES);
        const game = games[Math.floor(this.random() * games.length)];
        if (!game) throw new TRPCError({ code: 'NOT_FOUND', message: 'No game for this level yet.' });
        // A window of up to 10 guessable moves, starting anywhere it still fits.
        const start = Math.floor(this.random() * (Math.max(0, game.guess.length - EXERCISES_PER_LEVEL) + 1));
        return { skill, level, game, plies: game.guess.slice(start, start + EXERCISES_PER_LEVEL) };
      }
      case 'structures':
        return { skill, level, structure: STRUCTURES[level - 1] as (typeof STRUCTURES)[number] };
      case 'good-bad-pieces':
        return { skill, level, pieces: PIECES[level - 1] as (typeof PIECES)[number] };
    }
  }

  game(id: string): MasterGame {
    const game = this.data.games.find((g) => g.id === id);
    if (!game) throw new TRPCError({ code: 'NOT_FOUND', message: 'Game not found.' });
    return game;
  }

  /** Up to 10 distinct items in random order. */
  private pick<T>(items: readonly T[]): T[] {
    const pool = [...items];
    const out: T[] = [];
    while (out.length < EXERCISES_PER_LEVEL && pool.length > 0) out.push(pool.splice(Math.floor(this.random() * pool.length), 1)[0] as T);
    if (out.length === 0) throw new TRPCError({ code: 'NOT_FOUND', message: 'No exercises for this level yet.' });
    return out;
  }

  /** Level n plays 2n half-moves from the opening of a random master game. */
  private visualize(level: number): VisualizeItem[] {
    const plies = level * 2;
    const games = this.pick(this.data.games.filter((g) => g.moves.length > plies + 1));
    const items: VisualizeItem[] = [];
    const seen = new Set<string>();
    for (const game of games) {
      const key = game.moves.slice(0, plies).join(' ');
      if (seen.has(key)) continue;
      const item = visualizeItem(`${game.id}:${plies}`, game.moves, plies, this.random);
      if (!item) continue;
      seen.add(key);
      items.push(item);
      if (items.length === VISUALIZE_SEQUENCES) break;
    }
    return items;
  }
}
