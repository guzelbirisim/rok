import { z } from 'zod';
import type { LessonStep, Marks, Sq } from './lesson';

/**
 * Advanced training exercises (spec slice 6): Visualize the board, Count the captures, Guess the move,
 * Pawn structures, Good and bad pieces and What do they want?. Content lives on the server
 * (`learn.exercises.next`); the browser grades and reports through `learn.record`.
 */

export const EXERCISE_SKILLS = ['visualize', 'counting', 'guess', 'structures', 'good-bad-pieces', 'threats'] as const;
export type ExerciseSkill = (typeof EXERCISE_SKILLS)[number];

/** A level is a set of 10 exercises (decision 6). Some skills count their own items, see each set. */
export const EXERCISES_PER_LEVEL = 10;

export const exercisesNextInput = z.object({
  skill: z.enum(EXERCISE_SKILLS),
  level: z.number().int().min(1).max(5),
});
export type ExercisesNextInput = z.infer<typeof exercisesNextInput>;

export const exercisesGameInput = z.object({ id: z.string().min(1).max(40) });

// ---------------------------------------------------------------------------------------------- Games

/** One engine candidate for a guessable ply. `win` is the mover's win% (0 to 100). */
export interface GuessCandidate {
  uci: string;
  san: string;
  win: number;
}

/** A ply the player guesses: what was played, how good it was and the engine's top moves. */
export interface GuessPly {
  /** Index into `MasterGame.moves` (0 is White's first move). */
  ply: number;
  played: string;
  win: number;
  top: GuessCandidate[];
}

export interface MasterGame {
  id: string;
  /** "Paul Morphy vs the Duke of Brunswick and Count Isouard" or "Lichess rapid game, 2026 · 2512 vs 2488". */
  title: string;
  /** "Paris, 1858". */
  place: string;
  year: number;
  result: '1-0' | '0-1' | '1/2-1/2';
  source: 'classic' | 'lichess';
  /** The side the player guesses for. */
  side: 'white' | 'black';
  /** Who to credit for an exact guess ("Exactly what Morphy played"); null for anonymous Lichess games. */
  hero: string | null;
  /** 1 short classics, 2 longer classics, 3 to 5 Lichess games. */
  level: number;
  /** SAN moves from the starting position. */
  moves: string[];
  /** Our notes, by ply index. */
  notes: Record<number, string>;
  guess: GuessPly[];
}

export interface GuessResult {
  points: 0 | 2 | 3 | 5;
  label: 'exact' | 'just-as-good' | 'close' | 'miss';
}

/**
 * Scores a guess without a live engine (spec, Master games): exact = 5; within 3 win% of the played
 * move = 3 ("Just as good"); within 10 = 2 ("Close"); otherwise, or a move the engine didn't list, 0.
 */
export function scoreGuess(ply: GuessPly, uci: string): GuessResult {
  if (uci === ply.played) return { points: 5, label: 'exact' };
  const candidate = ply.top.find((c) => c.uci === uci);
  if (!candidate) return { points: 0, label: 'miss' };
  const gap = ply.win - candidate.win;
  if (gap <= 3) return { points: 3, label: 'just-as-good' };
  if (gap <= 10) return { points: 2, label: 'close' };
  return { points: 0, label: 'miss' };
}

/** A guess counts toward the level when it scores at least "Close". */
export const guessHit = (r: GuessResult) => r.points >= 2;

// ------------------------------------------------------------------------------------------ Visualize

export type VisualizeQuestion =
  | { kind: 'tap'; text: string; answer: Sq }
  | { kind: 'choose'; text: string; options: { text: string; correct: boolean }[] };

/** Moves from the starting position (level n plays 2n half-moves) and two questions about the result. */
export interface VisualizeItem {
  id: string;
  moves: string[];
  /** The position after the moves, shown once both questions are answered. */
  fen: string;
  questions: [VisualizeQuestion, VisualizeQuestion];
}

// ------------------------------------------------------------------------------------------- Counting

/** "Is Nxe5 safe?": a capture on a square with at least two attackers and one defender. */
export interface CountingItem {
  id: string;
  fen: string;
  /** The capture, UCI and SAN. */
  uci: string;
  san: string;
  /** Pieces of the side to move that hit the square (x-rays included), and the other side's defenders. */
  attackers: Sq[];
  defenders: Sq[];
  /** True when the capture doesn't lose material. */
  safe: boolean;
  options: { text: string; correct: boolean }[];
  /** Our explanation, shown after answering. */
  explain: string;
  level: number;
}

// -------------------------------------------------------------------------------------------- Threats

export interface ThreatOption {
  san: string;
  uci: string;
  /** "Qxb7, winning a pawn and hitting the rook". */
  caption: string;
  threat: boolean;
  /** Why it is or isn't a threat. */
  why: string;
}

/** "What does White want?": the position after the opponent's move; tap every real threat. */
export interface ThreatItem {
  id: string;
  /** The player is to move. */
  fen: string;
  /** The opponent's last move, SAN and squares. */
  last: { san: string; from: Sq; to: Sq };
  options: ThreatOption[];
  level: number;
}

// ------------------------------------------------------------------------------- Hand-written content

/** A pawn structure level: the explained model position, its "wants" lists, questions, then Play it. */
export interface StructureLevel {
  level: number;
  title: string;
  /** One or two sentences under the title. */
  intro: string;
  fen: string;
  marks: Marks;
  /** Legend rows for the marked squares. */
  legend: { mark: 'good' | 'bad' | 'circle'; text: string }[];
  wants: { white: string[]; black: string[] };
  /** Questions in the lesson format (`choose` and `move`). */
  steps: LessonStep[];
  /** The model position for "Play it from both sides": 15 moves against the bot as each color. */
  play: { fen: string };
}

/** Good and bad pieces: 6 positions per level in the lesson format. */
export interface PiecesLevel {
  level: number;
  title: string;
  intro: string;
  steps: LessonStep[];
}

/** "Play it from both sides": moves per game and how far the eval may drop. */
export const PLAY_MOVES = 15;
export const PLAY_MAX_DROP_CP = 50;
export const PLAY_BOT_LEVEL = 6;

// ------------------------------------------------------------------------------------------- next()

export type ExerciseSet =
  | { skill: 'visualize'; level: number; items: VisualizeItem[] }
  | { skill: 'counting'; level: number; items: CountingItem[] }
  | { skill: 'guess'; level: number; game: MasterGame; plies: GuessPly[] }
  | { skill: 'structures'; level: number; structure: StructureLevel }
  | { skill: 'good-bad-pieces'; level: number; pieces: PiecesLevel }
  | { skill: 'threats'; level: number; items: ThreatItem[] };

/** Stars for a level attempt: 0 below the 70% pass mark, 1 from 70%, 2 from 80%, 3 from 90%. */
export function levelStars(score: number, total: number): number {
  if (total <= 0 || score * 10 < total * 7) return 0;
  if (score * 10 >= total * 9) return 3;
  if (score * 10 >= total * 8) return 2;
  return 1;
}
