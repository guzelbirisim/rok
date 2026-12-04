import type { UnitId } from './catalog';

/**
 * The lesson format shared by the Chess School and the hand-written exercises (traps, structures,
 * good and bad pieces). Text supports two marks only: `[[Nc7]]` (lime move or square) and `*words*` (yellow emphasis).
 */
export type Sq = string; // 'e4'

export interface Marks {
  arrows?: { from: Sq; to: Sq; tint?: 'lime' | 'cyan' | 'pink' | 'orange' }[];
  circles?: Sq[];
  good?: Sq[];
  bad?: Sq[];
}

export type LessonStep =
  | { kind: 'explain'; text: string; fen: string; marks?: Marks }
  /**
   * `line` alternates player and scripted replies in UCI. 'any-mate' accepts any mating first move.
   * `setup` (UCI) is an opponent move played from `fen`, animated, before the player's turn (puzzles).
   */
  | {
      kind: 'move';
      text: string;
      fen: string;
      setup?: string;
      line: string[];
      accept?: 'line' | 'any-mate';
      hint: string;
      wrong?: Record<string, string>;
      done: string;
      marks?: Marks;
    }
  | { kind: 'choose'; text: string; fen?: string; options: { text: string; correct?: true; why: string }[]; marks?: Marks }
  /** One piece on an empty board (chess.js needs kings, so moves come from `pieceMoves` in packages/rules). */
  | { kind: 'collect'; text: string; piece: 'R' | 'B' | 'N' | 'Q' | 'K' | 'P'; from: Sq; targets: Sq[]; blocked?: Sq[]; par: number };

export interface Lesson {
  id: string;
  unit: UnitId;
  title: string;
  summary: string;
  minutes: number;
  steps: LessonStep[];
}
