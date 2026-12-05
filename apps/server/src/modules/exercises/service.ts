import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { I18n } from '@lingui/core';
import {
  DEFAULT_LOCALE,
  EXERCISES_PER_LEVEL,
  type ExerciseSet,
  type ExercisesNextInput,
  type Locale,
  type MasterGame,
  type PiecesLevel,
  type StructureLevel,
  type VisualizeItem,
} from '@rok/shared';
import { i18nFor, UserError } from '../../i18n';
import { localizeStep, perLocale, type Translate, translator } from '../learn/localize';
import { COUNTING_FILE, GAMES_FILE, THREATS_FILE } from './content/files';
import { PIECES } from './content/pieces';
import { STRUCTURES } from './content/structures';
import { type CountingSource, countingItem, type ThreatSource, threatItem } from './text';
import { visualizeItem } from './visualize';

/** Guess the move needs at least this many guessable moves in a game. */
export const MIN_GUESS_PLIES = 5;
/** Visualization: 5 sequences of two questions make the level's 10. */
const VISUALIZE_SEQUENCES = EXERCISES_PER_LEVEL / 2;

export interface ExerciseContent {
  games: MasterGame[];
  counting: CountingSource[];
  threats: ThreatSource[];
}

/** Reads the committed data files (see scripts/learn/build-games.ts and build-exercises.ts). */
export function loadExerciseContent(): ExerciseContent {
  // Our own build output, validated by content.test.ts, so the shapes are trusted here.
  const games: { games: MasterGame[] } = JSON.parse(gunzipSync(fs.readFileSync(GAMES_FILE)).toString('utf8'));
  const counting: { items: CountingSource[] } = JSON.parse(fs.readFileSync(COUNTING_FILE, 'utf8'));
  const threats: { items: ThreatSource[] } = JSON.parse(fs.readFileSync(THREATS_FILE, 'utf8'));
  return { games: games.games, counting: counting.items, threats: threats.items };
}

const structures = perLocale((t): readonly StructureLevel[] =>
  STRUCTURES.map((s) => ({
    ...s,
    title: t(s.title),
    intro: t(s.intro),
    legend: s.legend.map((row) => ({ ...row, text: t(row.text) })),
    wants: { white: s.wants.white.map(t), black: s.wants.black.map(t) },
    steps: s.steps.map((step) => localizeStep(step, t)),
  })),
);

const pieces = perLocale((t): readonly PiecesLevel[] =>
  PIECES.map((p) => ({ ...p, title: t(p.title), intro: t(p.intro), steps: p.steps.map((step) => localizeStep(step, t)) })),
);

const LICHESS_TITLE = /^Lichess (rapid|classical) game, (\d+) · (\d+) vs (\d+)$/;

/** A master game with our notes and the Lichess caption in the player's language; names and places stay. */
function localizeGame(game: MasterGame, t: Translate, i18n: I18n): MasterGame {
  const lichess = LICHESS_TITLE.exec(game.title);
  const values = lichess ? { year: lichess[2], white: lichess[3], black: lichess[4] } : null;
  return {
    ...game,
    title: !values
      ? game.title
      : lichess?.[1] === 'rapid'
        ? i18n._('Lichess rapid game, {year} · {white} vs {black}', values)
        : i18n._('Lichess classical game, {year} · {white} vs {black}', values),
    notes: Object.fromEntries(Object.entries(game.notes).map(([ply, note]) => [ply, t(note)])),
  };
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

  next({ skill, level }: ExercisesNextInput, locale: Locale = DEFAULT_LOCALE): ExerciseSet {
    const i18n = i18nFor(locale);
    switch (skill) {
      case 'visualize':
        return { skill, level, items: this.visualize(level, i18n) };
      case 'counting':
        return { skill, level, items: this.pick(this.data.counting.filter((c) => c.level === level)).map((c) => countingItem(c, i18n)) };
      case 'threats':
        return { skill, level, items: this.pick(this.data.threats.filter((t) => t.level === level)).map((t) => threatItem(t, i18n)) };
      case 'guess': {
        const games = this.data.games.filter((g) => g.level === level && g.guess.length >= MIN_GUESS_PLIES);
        const game = games[Math.floor(this.random() * games.length)];
        if (!game) throw new UserError('NOT_FOUND', /*i18n*/ 'No game for this level yet.');
        // A window of up to 10 guessable moves, starting anywhere it still fits.
        const start = Math.floor(this.random() * (Math.max(0, game.guess.length - EXERCISES_PER_LEVEL) + 1));
        const localized = localizeGame(game, translator(locale), i18n);
        return { skill, level, game: localized, plies: game.guess.slice(start, start + EXERCISES_PER_LEVEL) };
      }
      case 'structures':
        return { skill, level, structure: structures(locale)[level - 1] as StructureLevel };
      case 'good-bad-pieces':
        return { skill, level, pieces: pieces(locale)[level - 1] as PiecesLevel };
    }
  }

  game(id: string, locale: Locale = DEFAULT_LOCALE): MasterGame {
    const game = this.data.games.find((g) => g.id === id);
    if (!game) throw new UserError('NOT_FOUND', /*i18n*/ 'Game not found.');
    return localizeGame(game, translator(locale), i18nFor(locale));
  }

  /** Up to 10 distinct items in random order. */
  private pick<T>(items: readonly T[]): T[] {
    const pool = [...items];
    const out: T[] = [];
    while (out.length < EXERCISES_PER_LEVEL && pool.length > 0) out.push(pool.splice(Math.floor(this.random() * pool.length), 1)[0] as T);
    if (out.length === 0) throw new UserError('NOT_FOUND', /*i18n*/ 'No exercises for this level yet.');
    return out;
  }

  /** Level n plays 2n half-moves from the opening of a random master game. */
  private visualize(level: number, i18n: I18n): VisualizeItem[] {
    const plies = level * 2;
    const games = this.pick(this.data.games.filter((g) => g.moves.length > plies + 1));
    const items: VisualizeItem[] = [];
    const seen = new Set<string>();
    for (const game of games) {
      const key = game.moves.slice(0, plies).join(' ');
      if (seen.has(key)) continue;
      const item = visualizeItem(`${game.id}:${plies}`, game.moves, plies, this.random, i18n);
      if (!item) continue;
      seen.add(key);
      items.push(item);
      if (items.length === VISUALIZE_SEQUENCES) break;
    }
    return items;
  }
}
