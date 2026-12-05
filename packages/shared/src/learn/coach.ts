import { z } from 'zod';
import type { DrillId, OpeningCourseId, UnitId } from './catalog';
import type { LibraryTheme } from './puzzles';

/** Games analyzed before weak spots and the plan open (decision 5). */
export const WEAK_SPOTS_MIN_GAMES = 5;
/** Weak spots look at this many of the player's latest games. */
export const WEAK_SPOTS_WINDOW = 20;

export const WEAK_SPOT_IDS = ['forks', 'back-rank', 'endgames', 'pins', 'openings', 'clock'] as const;
export type WeakSpotId = (typeof WEAK_SPOT_IDS)[number];

export const WEAK_SPOT_TITLES: Record<WeakSpotId, string> = {
  forks: /*i18n*/ 'Forks',
  'back-rank': /*i18n*/ 'Back-rank mates',
  endgames: /*i18n*/ 'Endgames',
  pins: /*i18n*/ 'Pins',
  openings: /*i18n*/ 'Openings',
  clock: /*i18n*/ 'Using your clock',
};

export interface WeakSpotView {
  id: WeakSpotId;
  /** 0 to 100, higher is better; null when the games say nothing yet (no endgames, no timed games). */
  score: number | null;
  caption: string | null;
}

export interface WeakSpotsView {
  /** Games among the latest 20 that have a review. */
  analyzed: number;
  /** Latest games still waiting for the coach. */
  pending: number;
  /** Null until 5 games are analyzed. */
  spots: WeakSpotView[] | null;
}

export type PlanItem =
  | { kind: 'puzzles'; theme: LibraryTheme; count: number; own: boolean }
  | { kind: 'lesson'; unit: UnitId; lesson: string; title: string }
  | { kind: 'skill'; skill: string; level: number; title: string }
  | { kind: 'drill'; drill: DrillId; title: string }
  | { kind: 'course'; course: OpeningCourseId; title: string }
  | { kind: 'training'; level: number };

export type PlanItemView = PlanItem & {
  minutes: number;
  /** Puzzles solved so far for a puzzles item, else 0 or 1. */
  progress: number;
  total: number;
  done: boolean;
};

export interface PlanView {
  /** UTC Monday of this plan, as days since 1970-01-01. */
  week: number;
  /** Null until weak spots open (5 analyzed games). */
  items: PlanItemView[] | null;
  minutes: number;
  done: boolean;
  /** Weeks in a row with a finished plan, this one included once done. */
  practiceStreak: number;
}

export const coachPlanStepInput = z.object({ step: z.number().int().min(0).max(2) });
export type CoachPlanStepInput = z.infer<typeof coachPlanStepInput>;
