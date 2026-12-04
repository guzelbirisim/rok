import { moveToUci, START_FEN } from '@rok/rules';
import type { OpeningColor, OpeningCourseId } from '@rok/shared';
import { Chess } from 'chess.js';
import { COURSES, type CourseSource } from './content/courses';
import { epdOf } from './lines';

/** One half-move of a course, resolved from SAN. */
export interface ResolvedStep {
  ply: number;
  uci: string;
  san: string;
  /** "3." or "3..." */
  number: string;
  own: boolean;
  /** Position before the move. */
  fen: string;
  epd: string;
  note: string | null;
}

export interface ResolvedCourse {
  source: CourseSource;
  steps: ResolvedStep[];
  /** Own moves' plies, in order. */
  ownPlies: number[];
  /** "1.e4 e5 2.Nf3 Nc6 3.Bc4" */
  start: string;
}

export const moveNumber = (ply: number) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '...'}`;

/** "1.e4 e5 2.Nf3": move numbers only before White's moves (and before a first Black move). */
export function pgnText(sans: readonly string[], firstPly = 0): string {
  return sans
    .map((san, i) => {
      const ply = firstPly + i;
      if (ply % 2 === 0) return `${moveNumber(ply)}${san}`;
      return i === 0 ? `${moveNumber(ply)}${san}` : san;
    })
    .join(' ');
}

/** Replays a course's SAN line; throws on an illegal move or a missing or extra note (content bug). */
export function resolveCourse(source: CourseSource): ResolvedCourse {
  const chess = new Chess(START_FEN);
  const own = source.color === 'white' ? 0 : 1;
  const steps: ResolvedStep[] = [];
  let note = 0;
  for (const [ply, san] of source.moves.split(/\s+/).entries()) {
    const fen = chess.fen();
    const move = chess.move(san);
    const isOwn = ply % 2 === own;
    steps.push({
      ply,
      uci: moveToUci(move),
      san: move.san,
      number: moveNumber(ply),
      own: isOwn,
      fen,
      epd: epdOf(fen),
      note: isOwn ? (source.notes[note++] ?? null) : null,
    });
    if (isOwn && steps[steps.length - 1]?.note === null) throw new Error(`${source.id}: no note for ${move.san}`);
  }
  if (note !== source.notes.length) throw new Error(`${source.id}: ${source.notes.length} notes for ${note} own moves`);
  return {
    source,
    steps,
    ownPlies: steps.filter((s) => s.own).map((s) => s.ply),
    start: pgnText(steps.slice(0, source.startPlies).map((s) => s.san)),
  };
}

let resolved: Map<OpeningCourseId, ResolvedCourse> | null = null;

/** All courses, resolved once on first use. */
export function courses(): Map<OpeningCourseId, ResolvedCourse> {
  resolved ??= new Map(COURSES.map((c) => [c.id, resolveCourse(c)]));
  return resolved;
}

/** The courses for one side, as candidates for naming a player's game. */
export function coursesFor(color: OpeningColor): ResolvedCourse[] {
  return [...courses().values()].filter((c) => c.source.color === color);
}
