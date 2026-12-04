import { MAX_AI_LEVEL, type Side } from '@rok/rules';
import {
  type LearnOverview,
  type LibraryTheme,
  type OpeningCourseId,
  type PlanItem,
  SCHOOL,
  SKILLS,
  type UnitId,
  type WeakSpotId,
  type WeakSpotView,
} from '@rok/shared';

export const DAY_MS = 86_400_000;
export const PLAN_PUZZLES = 10;

/** The UTC Monday on or before `ms`, as days since 1970-01-01 (a Thursday). */
export function weekOf(ms: number): number {
  const day = Math.floor(ms / DAY_MS);
  return day - ((day + 3) % 7);
}

/** The practice streak to show this week: it survives until a whole week passes without a finished plan. */
export function shownPracticeStreak(streak: number, lastPlanWeek: number | null, week: number): number {
  return lastPlanWeek === week || lastPlanWeek === week - 7 ? streak : 0;
}

/** The streak once this week's plan is finished (decision 11): one more after last week, else a fresh 1. */
export function streakAfterFinish(streak: number, lastPlanWeek: number | null, week: number): number {
  if (lastPlanWeek === week) return streak;
  return lastPlanWeek === week - 7 ? streak + 1 : 1;
}

const TACTIC_THEMES: Partial<Record<WeakSpotId, LibraryTheme>> = { forks: 'fork', 'back-rank': 'backRankMate', pins: 'pin' };

export interface PlanContext {
  spots: readonly WeakSpotView[];
  overview: LearnOverview;
  /** The player's most played opening and the course for it, from the reviews. */
  mainOpening: { name: string | null; course: OpeningCourseId | null; color: Side } | null;
  /** Highest bot level the player beat in the reviewed games. */
  bestBotBeaten: number | null;
}

function byScore(spots: readonly WeakSpotView[]): WeakSpotView[] {
  return spots.filter((s) => s.score !== null).sort((a, b) => a.score! - b.score!);
}

function nextLesson(overview: LearnOverview, unit: UnitId): PlanItem | null {
  const lesson = overview.school.units.find((u) => u.id === unit)?.lessons.find((l) => l.state === 'next');
  return lesson ? { kind: 'lesson', unit, lesson: lesson.id, title: lesson.title } : null;
}

const puzzles = (theme: LibraryTheme, own = false): PlanItem => ({ kind: 'puzzles', theme, count: PLAN_PUZZLES, own });

function courseItem(ctx: PlanContext): PlanItem {
  const color = ctx.mainOpening?.color ?? 'white';
  const course = ctx.mainOpening?.course ?? (color === 'white' ? 'italian' : 'italian-black');
  const title = ctx.mainOpening?.course && ctx.mainOpening.name ? (ctx.mainOpening.name.split(':')[0] ?? 'Italian Game') : 'Italian Game';
  return { kind: 'course', course, title };
}

/** The lesson or skill for a weak spot (map in the spec): null for the clock, which the training game covers. */
function itemFor(id: WeakSpotId, ctx: PlanContext): PlanItem | null {
  const { overview } = ctx;
  switch (id) {
    case 'forks':
      return nextLesson(overview, 'forks') ?? puzzles('fork');
    case 'back-rank': {
      const lesson = overview.school.units.find((u) => u.id === 'mates')?.lessons.find((l) => l.id === 'back-rank');
      return lesson?.state === 'next' ? { kind: 'lesson', unit: 'mates', lesson: lesson.id, title: lesson.title } : puzzles('backRankMate');
    }
    case 'pins':
      return nextLesson(overview, 'pins') ?? puzzles('pin');
    case 'endgames': {
      const skill = overview.advanced.skills.find((s) => s.id === 'rook-endings');
      if (skill?.state === 'open' && skill.levels < 5)
        return { kind: 'skill', skill: skill.id, level: skill.levels + 1, title: SKILLS.find((s) => s.id === skill.id)!.title };
      if (overview.practice.tools.find((t) => t.id === 'drills')?.open) return { kind: 'drill', drill: 'queen-mate', title: 'Queen mate' };
      return puzzles('endgame');
    }
    case 'openings':
      return courseItem(ctx);
    case 'clock':
      return null;
  }
}

const sameItem = (a: PlanItem, b: PlanItem) => a.kind === 'puzzles' && b.kind === 'puzzles' && a.theme === b.theme;

/**
 * This week's three items (spec, Weak spots and plan): puzzles for the weakest tactic, the lesson or skill for
 * the second-weakest area, and a training game one level above the best bot beaten (at least level 2).
 * `ownPuzzles` says whether the player has own-game puzzles for a theme, which then come first.
 */
export function composePlan(ctx: PlanContext, ownPuzzles: (theme: LibraryTheme) => boolean): PlanItem[] {
  const sorted = byScore(ctx.spots);
  const tactic = sorted.find((s) => TACTIC_THEMES[s.id]) ?? null;
  const theme = tactic ? TACTIC_THEMES[tactic.id]! : 'fork';
  const first = puzzles(theme, ownPuzzles(theme));

  // The second-weakest area, skipping anything that would repeat the first item or the training game.
  const order = [...sorted.slice(1), ...sorted.slice(0, 1)];
  let second: PlanItem | null = null;
  for (const spot of order) {
    const item = itemFor(spot.id, ctx);
    if (item && !sameItem(item, first)) {
      second = item;
      break;
    }
  }
  const level = Math.min(MAX_AI_LEVEL, Math.max(2, (ctx.bestBotBeaten ?? 0) + 1));
  return [first, second ?? courseItem(ctx), { kind: 'training', level }];
}

/** Rough minutes per item, for "about 20 minutes". */
export function itemMinutes(item: PlanItem): number {
  switch (item.kind) {
    case 'puzzles':
      return item.count;
    case 'lesson':
      return SCHOOL.find((u) => u.id === item.unit)?.lessons.find((l) => l.id === item.lesson)?.minutes ?? 5;
    case 'skill':
      return 10;
    case 'drill':
      return 5;
    case 'course':
      return 8;
    case 'training':
      return 15;
  }
}

/** The Learn progress id an item's progress is read from; null for puzzles and the training game. */
export function planProgressId(item: PlanItem): string | null {
  switch (item.kind) {
    case 'lesson':
      return `school/${item.unit}/${item.lesson}`;
    case 'skill':
      return `skill/${item.skill}/${item.level}`;
    case 'drill':
      return `drill/${item.drill}`;
    case 'course':
      return `opening/${item.course}`;
    default:
      return null;
  }
}
