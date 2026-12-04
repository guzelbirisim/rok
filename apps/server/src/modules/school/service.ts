import { type Lesson, type LessonStep, type LibraryPuzzle, SCHOOL, type UnitId } from '@rok/shared';
import { TRPCError } from '@trpc/server';
import { Chess } from 'chess.js';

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
  private lessons: Map<string, Lesson> | null = null;
  private readonly puzzles: PuzzlePicker;
  private readonly random: () => number;

  constructor(deps: SchoolServiceDeps) {
    this.puzzles = deps.puzzles;
    this.random = deps.random ?? Math.random;
  }

  /** A lesson, or a fresh checkpoint, by unit and lesson id. Locks are not checked: replaying is fine, recording checks them. */
  async lesson(unitId: string, lessonId: string): Promise<Lesson> {
    const unit = SCHOOL.find((u) => u.id === unitId);
    const entry = unit?.lessons.find((l) => l.id === lessonId);
    if (!unit || !entry) throw new TRPCError({ code: 'NOT_FOUND', message: 'That lesson does not exist.' });
    if (entry.checkpoint) return this.checkpoint(unit.id, entry.checkpoint.themes, entry.checkpoint.maxRating);
    const lesson = (await this.content()).get(`${unit.id}/${entry.id}`);
    if (!lesson) throw new TRPCError({ code: 'NOT_FOUND', message: 'That lesson does not exist.' });
    return lesson;
  }

  private async content(): Promise<Map<string, Lesson>> {
    // Spec, Architecture: content is read lazily on first use, never preloaded at startup.
    if (!this.lessons) {
      const { LESSONS } = await import('./content');
      this.lessons = new Map(LESSONS.map((l) => [l.id, l]));
    }
    return this.lessons;
  }

  private checkpoint(unit: UnitId, themes: readonly string[], maxRating: number = CHECKPOINT_BAND.max): Lesson {
    const picked = this.puzzles.pick(themes, { min: CHECKPOINT_BAND.min, max: maxRating }, CHECKPOINT_PUZZLES, this.random);
    const steps = picked.map(puzzleStep).filter((s): s is LessonStep => s !== null);
    if (steps.length < CHECKPOINT_PUZZLES)
      throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Checkpoint puzzles are not available yet. Try again later.' });
    const title = SCHOOL.find((u) => u.id === unit)?.title ?? 'Checkpoint';
    return {
      id: `${unit}/checkpoint`,
      unit,
      title: 'Checkpoint',
      summary: `${title}: checkpoint`,
      minutes: 5,
      steps,
    };
  }
}

/**
 * A library puzzle as a lesson `move` step: `fen` is the position before the opponent's setup move, which the
 * player animates (`setup`); the rest is the line. Mate puzzles accept any mating move on the last ply
 * (like Lichess). Null if the puzzle doesn't replay.
 */
export function puzzleStep(puzzle: LibraryPuzzle): LessonStep | null {
  const [setup, ...line] = puzzle.moves;
  if (!setup || line.length === 0) return null;
  const chess = new Chess(puzzle.fen);
  try {
    chess.move(uciMove(setup));
    const probe = new Chess(chess.fen());
    for (const uci of line) probe.move(uciMove(uci));
    const side = chess.turn() === 'w' ? 'White' : 'Black';
    const mateInOne = line.length === 1 && probe.isCheckmate();
    return {
      kind: 'move',
      fen: puzzle.fen,
      setup,
      line,
      ...(mateInOne ? { accept: 'any-mate' as const } : {}),
      text: mateInOne ? `${side} to move. Find the *checkmate*.` : `${side} to move. Find the best move and win something.`,
      hint: 'Look at every check, capture and threat first.',
      done: 'Solved!',
    };
  } catch {
    return null;
  }
}

function uciMove(uci: string): { from: string; to: string; promotion?: string } {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 ? { promotion: uci.slice(4) } : {}) };
}
