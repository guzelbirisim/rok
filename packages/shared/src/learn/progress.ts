import { z } from 'zod';
import type { SkillColumn, UnitId } from './catalog';

/**
 * One finished attempt at a Learn item, graded in the browser (spec decision 9). The server checks
 * the id against the catalog and the bounds, then keeps the best result.
 */
export const learnRecordInput = z
  .object({
    /** Catalog progress id, e.g. "school/forks/knight-fork" or "skill/visualize/2". */
    item: z.string().min(1).max(80),
    /** Exercise inside the item (a puzzle id, a position), for the attempt log only. */
    exercise: z.string().max(80).optional(),
    outcome: z.enum(['pass', 'fail']),
    /** Lessons, checkpoints, drills and courses. */
    stars: z.number().int().min(0).max(3).optional(),
    /** Skill levels: correct answers out of `total`. */
    score: z.number().int().min(0).max(1000).optional(),
    total: z.number().int().min(1).max(1000).optional(),
    ms: z
      .number()
      .int()
      .min(0)
      .max(24 * 60 * 60_000)
      .optional(),
  })
  .refine((r) => (r.score === undefined) === (r.total === undefined), { message: 'Send score and total together' })
  .refine((r) => r.score === undefined || r.total === undefined || r.score <= r.total, { message: 'Score is above the total' });
export type LearnRecordInput = z.infer<typeof learnRecordInput>;

/**
 * The optional placement check ("skip ahead", decision 5): 6 puzzles, 5 solved records `placementPassed`, which
 * moves the recommendation from the School to Advanced training. Nothing is locked either way.
 */
export const learnPlacementInput = z.object({ solved: z.number().int().min(0).max(6) });
export const PLACEMENT_PUZZLES = 6;
export const PLACEMENT_PASS = 5;

// Everything in Learn is open: players jump anywhere. The states only guide them.
/** `next`: the recommended lesson of its unit (the first unfinished one); `open`: any other unfinished lesson. */
export type LessonState = 'done' | 'next' | 'open';
/** `current`: the recommended unit (the first unfinished one); `open`: any other unfinished unit. */
export type UnitState = 'done' | 'current' | 'open';

export interface LessonProgressView {
  id: string;
  title: string;
  checkpoint: boolean;
  state: LessonState;
  /** Best stars, 0 when not finished. */
  stars: number;
}

export interface UnitProgressView {
  id: UnitId;
  title: string;
  piece: string;
  state: UnitState;
  /** Finished lessons ("3 of 6"). */
  done: number;
  total: number;
  /** Shown once every lesson is done: the average of its lessons' stars, rounded down. */
  stars: number | null;
  lessons: LessonProgressView[];
}

/** `later`: not built yet ("Coming later"); every other skill is open at any level. */
export type SkillState = 'open' | 'later';

export interface SkillProgressView {
  id: string;
  title: string;
  column: SkillColumn;
  index: number;
  /** Passed levels, 0 to 5 (in any order: levels can be started anywhere). */
  levels: number;
  /** Which levels were passed, ascending. */
  passedLevels: number[];
  /** The recommended level to play: the lowest one not passed yet; null once all 5 are. */
  next: number | null;
  state: SkillState;
}

/** Where Continue goes. */
export type LearnTarget =
  | { kind: 'lesson'; unit: UnitId; lesson: string; label: string; title: string; summary: string; steps: number; minutes: number }
  | { kind: 'skill'; skill: string; level: number; label: string; title: string };

export type PracticeToolId = 'puzzles' | 'drills' | 'training' | 'weak-spots' | 'openings';

export interface PracticeToolView {
  id: PracticeToolId;
  open: boolean;
  /** Progress toward opening it ("2 of 5 games analyzed"); only data-dependent tools wait. */
  note: string | null;
}

export interface LearnOverview {
  school: { units: UnitProgressView[]; stars: number; maxStars: number; finished: boolean };
  /** Start here: the global recommendation (Continue and Up next); null once everything is done. */
  next: LearnTarget | null;
  /** Which tab `/learn` opens: Advanced training once the School is finished or the placement check passed. */
  home: 'school' | 'advanced';
  advanced: { placementPassed: boolean; skills: SkillProgressView[]; trainingLevel: number };
  practice: { tools: PracticeToolView[]; puzzleLevel: number; puzzleStreak: number; practiceStreak: number };
}
