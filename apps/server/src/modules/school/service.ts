import {
  type CatalogLesson,
  DEFAULT_LOCALE,
  type Lesson,
  type LessonStep,
  type LibraryPuzzle,
  type Locale,
  SCHOOL,
  type UnitId,
} from '@rok/shared';
import { Chess } from 'chess.js';
import { i18nFor, UserError } from '../../i18n';
import { localizeLesson, localizeStep, translator } from '../learn/localize';

/** The slice of the puzzles service checkpoints need (spec, Build plan slice 2). */
export interface PuzzlePicker {
  pick(themes: readonly string[], band: { min: number; max: number }, n: number, random?: () => number): LibraryPuzzle[];
}

export interface SchoolServiceDeps {
  puzzles: PuzzlePicker;
  random?: () => number;
}

export const CHECKPOINT_PUZZLES = 6;
const CHECKPOINT_BAND = { min: 400, max: 900 } as const;

/**
 * Chess School content: the hand-written lessons (loaded on first use) and checkpoints built from
 * library puzzles. Progress is recorded by the browser through `learn.record`, never here.
 */
export class SchoolService {
  /** Lessons by `<unit>/<lesson>`, one translated copy per language. */
  private readonly lessons = new Map<Locale, Promise<Map<string, Lesson>>>();
  private readonly puzzles: PuzzlePicker;
  private readonly random: () => number;

  constructor(deps: SchoolServiceDeps) {
    this.puzzles = deps.puzzles;
    this.random = deps.random ?? Math.random;
  }

  /** A lesson, or a fresh checkpoint, by unit and lesson id. Locks are not checked: replaying is fine, recording checks them. */
  async lesson(unitId: string, lessonId: string, locale: Locale = DEFAULT_LOCALE): Promise<Lesson> {
    const unit = SCHOOL.find((u) => u.id === unitId);
    const entry = unit?.lessons.find((l) => l.id === lessonId);
    if (!unit || !entry) throw new UserError('NOT_FOUND', /*i18n*/ 'That lesson does not exist.');
    if (entry.checkpoint) return this.checkpoint(unit.id, entry.checkpoint, locale);
    const lesson = (await this.content(locale)).get(`${unit.id}/${entry.id}`);
    if (!lesson) throw new UserError('NOT_FOUND', /*i18n*/ 'That lesson does not exist.');
    return lesson;
  }

  private content(locale: Locale): Promise<Map<string, Lesson>> {
    let found = this.lessons.get(locale);
    if (!found) {
      // Spec, Architecture: content is read lazily on first use, never preloaded at startup.
      const t = translator(locale);
      found = import('./content').then(({ LESSONS }) => new Map(LESSONS.map((l) => [l.id, localizeLesson(l, t)])));
      this.lessons.set(locale, found);
    }
    return found;
  }

  private checkpoint(unit: UnitId, { themes, maxRating }: NonNullable<CatalogLesson['checkpoint']>, locale: Locale): Lesson {
    // Twice as many as needed, since puzzleStep drops the few puzzles the lesson player can't grade.
    const band = { min: CHECKPOINT_BAND.min, max: maxRating ?? CHECKPOINT_BAND.max };
    const picked = this.puzzles.pick(themes, band, CHECKPOINT_PUZZLES * 2, this.random);
    const t = translator(locale);
    const steps = picked
      .map(puzzleStep)
      .filter((s): s is LessonStep => s !== null)
      .slice(0, CHECKPOINT_PUZZLES)
      .map((s) => localizeStep(s, t));
    if (steps.length < CHECKPOINT_PUZZLES)
      throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Checkpoint puzzles are not available yet. Try again later.');
    const i18n = i18nFor(locale);
    const title = t(SCHOOL.find((u) => u.id === unit)?.title ?? '');
    return {
      id: `${unit}/checkpoint`,
      unit,
      title: t('Checkpoint'),
      summary: i18n._('{title}: checkpoint', { title }),
      minutes: 5,
      steps,
    };
  }
}

/**
 * A library puzzle as a lesson `move` step: `fen` is the position before the opponent's setup move, which the
 * player animates (`setup`); the rest is the line. A mate in one accepts any mating move (like Lichess).
 * Null if the puzzle doesn't replay, or if a longer mate ends with a choice of mates: the lesson player
 * only takes the line's own last move there, so another mate would count as wrong.
 */
export function puzzleStep(puzzle: LibraryPuzzle): LessonStep | null {
  const [setup, ...line] = puzzle.moves;
  if (!setup || line.length === 0) return null;
  const chess = new Chess(puzzle.fen);
  try {
    chess.move(uciMove(setup));
    const probe = new Chess(chess.fen());
    for (const uci of line.slice(0, -1)) probe.move(uciMove(uci));
    const mates = probe.moves({ verbose: true }).filter((m) => m.san.endsWith('#')).length;
    probe.move(uciMove(line.at(-1) ?? ''));
    const mate = probe.isCheckmate();
    if (mate && line.length > 1 && mates > 1) return null;
    const white = chess.turn() === 'w';
    const mateInOne = mate && line.length === 1;
    return {
      kind: 'move',
      fen: puzzle.fen,
      setup,
      line,
      ...(mateInOne ? { accept: 'any-mate' as const } : {}),
      text: mate
        ? white
          ? /*i18n*/ 'White to move. Find the *checkmate*.'
          : /*i18n*/ 'Black to move. Find the *checkmate*.'
        : white
          ? /*i18n*/ 'White to move. Find the best move and win something.'
          : /*i18n*/ 'Black to move. Find the best move and win something.',
      hint: /*i18n*/ 'Look at every check, capture and threat first.',
      done: /*i18n*/ 'Solved!',
    };
  } catch {
    return null;
  }
}

function uciMove(uci: string): { from: string; to: string; promotion?: string } {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci.slice(4) } : {}) };
}
