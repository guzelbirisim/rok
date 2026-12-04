import { z } from 'zod';
import { OPENING_COURSE_IDS, type OpeningCourseId } from './catalog';
import type { Lesson } from './lesson';
import type { LibraryPuzzle } from './puzzles';

/** Opening courses, the trainer and the spaced-repetition repertoire (spec, Openings and Repertoire). */

export type OpeningColor = 'white' | 'black';
const color = z.enum(['white', 'black']);
const uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'Not a UCI move');
const courseId = z.enum(OPENING_COURSE_IDS);

/** A reply players often choose in a course position, from the Lichess game sample (both players 1800+). */
export interface PopularMove {
  uci: string;
  san: string;
  /** Opening name of the position it leads to, when the opening list has one. */
  name: string | null;
  /** Percent of sampled games that chose it here. */
  share: number;
}

/** One half-move of a course. */
export interface CourseStep {
  uci: string;
  san: string;
  /** "3." or "3..." */
  number: string;
  /** The player's own move: it has an explanation and is quizzed. Replies are played for them. */
  own: boolean;
  /** Why the move is played (own moves). Uses the lesson marks `[[Bc4]]` and `*words*`. */
  text: string | null;
  /** What players choose in the position before this move, most popular first. */
  popular: PopularMove[];
  /** Own moves: right twice in the quiz, on different days. */
  learned: boolean;
}

export interface CourseSummary {
  id: OpeningCourseId;
  title: string;
  color: OpeningColor;
  /** One line about the opening's idea. */
  summary: string;
  /** The first moves that define it, e.g. "1.e4 e5 2.Nf3 Nc6 3.Bc4". */
  start: string;
  ownMoves: number;
  learned: number;
  /** Best quiz result, 0 to 3. */
  stars: number;
  inRepertoire: boolean;
}

export interface CourseView extends CourseSummary {
  steps: CourseStep[];
}

export const openingCourseInput = z.object({ id: courseId });
/** One quiz answer for the course move at `ply` (0-based half-move). */
export const openingQuizInput = z.object({ course: courseId, ply: z.number().int().min(0).max(80), correct: z.boolean() });
export type OpeningQuizInput = z.infer<typeof openingQuizInput>;

export interface QuizAnswerView {
  learned: boolean;
  /** Learned own moves in the course after this answer. */
  learnedMoves: number;
}

// Repertoire

export interface RepertoireLineView {
  id: string;
  color: OpeningColor;
  name: string;
  /** "vs 1...e5" (White) or "vs 1.e4" (Black); the opponent's first move. */
  versus: string;
  /** The own move that makes the line what it is, e.g. "3.Bc4". */
  keyMove: string;
  /** "1.e4 e5 2.Nf3" */
  pgn: string;
  moves: string[];
  /** Cards (own positions) this line covers. */
  positions: number;
  due: number;
  /** Every card in box 2 or higher. */
  learned: boolean;
  /** `course:<id>`, `game:<id>`. */
  source: string;
}

export interface RepertoireCardView {
  epd: string;
  /** Full FEN for the board. */
  fen: string;
  color: OpeningColor;
  /** "Italian Game: after 3.Bc4" */
  title: string;
  /** The opponent's move into this position, UCI, for the last-move highlight; null at the start. */
  lastMove: string | null;
  box: number;
  /** Epoch day (UTC). */
  due: number;
}

export interface RepertoireNoticeView {
  id: string;
  gameId: string;
  kind: 'left-line' | 'uncovered';
  color: OpeningColor;
  /** "Against Bob you played 3.Nc3 instead of 3.Bc4." */
  text: string;
  /** The move to add or remember: the repertoire move (left-line) or the engine's choice (uncovered). */
  suggested: { uci: string; san: string } | null;
  /** For `uncovered`: the game's moves up to the gap plus `suggested`, ready for addLine. */
  line: string[] | null;
  /** Opening name for the line, from the opening list. */
  name: string;
}

export interface RepertoireView {
  lines: RepertoireLineView[];
  /** All cards due today or earlier. */
  dueCount: number;
  /** The first due cards, for the mini boards. */
  due: RepertoireCardView[];
  notices: RepertoireNoticeView[];
  /** Cards in box 2 or higher, and what the next skill level needs. */
  learnedCards: number;
  level: number;
  nextLevelAt: number | null;
}

/** A move in a new line that Stockfish thinks loses 8 win% or more. */
export interface LineWarning {
  /** Index into the line's moves. */
  ply: number;
  played: { uci: string; san: string };
  best: { uci: string; san: string };
  /** Win% the played move gives away. */
  drop: number;
}

export interface LinePreview {
  color: OpeningColor;
  name: string;
  moves: string[];
  sans: string[];
  warnings: LineWarning[];
  /** Passed back to addLine: `game:<id>`. */
  source: string;
}

export const repertoireAddLineInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('course'), course: courseId }),
  z.object({
    kind: z.literal('moves'),
    color,
    moves: z.array(uci).min(1).max(40),
    name: z.string().trim().min(1).max(80),
    /** Where it came from: `game:<id>` or `notice:<id>`. */
    source: z.string().max(80),
  }),
]);
export type RepertoireAddLineInput = z.infer<typeof repertoireAddLineInput>;

export const repertoireFromGameInput = z.object({ gameId: z.string().min(1).max(64) });
export const repertoireAnswerInput = z.object({ epd: z.string().min(10).max(100), uci });
export const repertoireDismissInput = z.object({ noticeId: z.string().min(1).max(64) });
export const repertoireRemoveLineInput = z.object({ lineId: z.string().min(1).max(64) });

export interface RepertoireAnswerView {
  correct: boolean;
  /** The repertoire's moves here. */
  expected: { uci: string; san: string }[];
  box: number;
  /** Days until it comes back. */
  inDays: number;
  dueCount: number;
}

/** A recent game the player can turn into a line. */
export interface RepertoireGameOption {
  id: string;
  color: OpeningColor;
  opponent: string;
  /** Opening name, if the game reached a named position. */
  opening: string | null;
  endedAt: number;
}

// Opening traps (skill "traps")

export const trapLevelInput = z.object({ level: z.number().int().min(1).max(5) });

export interface TrapLevelView {
  level: number;
  /** Named traps, played with the lesson player. */
  traps: Lesson[];
  /** Library puzzles themed `opening`, played like puzzles (no rating change). */
  puzzles: LibraryPuzzle[];
  /** Graded answers in the level: move and choose steps of the traps plus one per puzzle. */
  total: number;
}
