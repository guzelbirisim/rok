import type { I18n } from '@lingui/core';
import { trainingLevel, unitStars } from '@rok/rules';
import {
  DEFAULT_LOCALE,
  type LearnOverview,
  type LearnTarget,
  type Locale,
  type PracticeToolView,
  SCHOOL,
  SCHOOL_MAX_STARS,
  SKILL_LEVELS,
  SKILLS,
  type SkillProgressView,
  schoolItemId,
  skillItemId,
  type UnitProgressView,
} from '@rok/shared';
import { i18nFor } from '../../i18n';
import { type Translate, translator } from './localize';

/** A player's stored progress, as the overview needs it. */
export interface ProgressState {
  /** Best stars per catalog item id. */
  stars: ReadonlyMap<string, number>;
  /** Skill level item ids that were passed. */
  passed: ReadonlySet<string>;
  placementPassed: boolean;
  puzzleLevel: number;
  puzzleStreak: number;
  practiceStreak: number;
  analyzedGames: number;
}

/** Analyzed games needed before Your weak spots opens (decision 5). */
export const WEAK_SPOTS_MIN_GAMES = 5;

/**
 * Every unit and lesson is open. The first unfinished unit is `current` (the recommended one), and in each
 * unit the first unfinished lesson is `next`.
 */
function schoolView(state: ProgressState, t: Translate): UnitProgressView[] {
  let recommended = false;
  return SCHOOL.map((unit) => {
    const lessonStars = unit.lessons.map((l) => state.stars.get(schoolItemId(unit.id, l.id)) ?? 0);
    const done = lessonStars.filter((s) => s >= 1).length;
    const finished = done === unit.lessons.length;
    const current = !finished && !recommended;
    if (current) recommended = true;
    const firstOpen = lessonStars.findIndex((s) => s < 1);
    return {
      id: unit.id,
      title: t(unit.title),
      piece: unit.piece,
      state: finished ? 'done' : current ? 'current' : 'open',
      done,
      total: unit.lessons.length,
      stars: unitStars(lessonStars),
      lessons: unit.lessons.map((l, i) => ({
        id: l.id,
        title: t(l.title),
        checkpoint: !!l.checkpoint,
        state: (lessonStars[i] ?? 0) >= 1 ? 'done' : i === firstOpen ? 'next' : 'open',
        stars: lessonStars[i] ?? 0,
      })),
    };
  });
}

/** Every built skill is open at any level; the recommended level is the lowest one not passed yet. */
function skillsView(state: ProgressState, t: Translate): SkillProgressView[] {
  return SKILLS.map((s) => {
    const passedLevels = Array.from({ length: SKILL_LEVELS }, (_, i) => i + 1).filter((n) => state.passed.has(skillItemId(s.id, n)));
    return {
      id: s.id,
      title: t(s.title),
      column: s.column,
      index: s.index,
      levels: passedLevels.length,
      passedLevels,
      next: Array.from({ length: SKILL_LEVELS }, (_, i) => i + 1).find((n) => !passedLevels.includes(n)) ?? null,
      state: s.later ? 'later' : 'open',
    };
  });
}

function lessonTarget(units: UnitProgressView[], t: Translate, i18n: I18n): LearnTarget | null {
  const unit = units.find((u) => u.state === 'current');
  const catalogUnit = SCHOOL.find((u) => u.id === unit?.id);
  const lesson = catalogUnit?.lessons.find((l) => unit?.lessons.find((v) => v.id === l.id)?.state === 'next');
  if (!unit || !lesson) return null;
  return {
    kind: 'lesson',
    unit: unit.id,
    lesson: lesson.id,
    label: i18n._('Continue: {title}', { title: unit.title }),
    title: t(lesson.title),
    summary: t(lesson.summary),
    steps: lesson.steps,
    minutes: lesson.minutes,
  };
}

/** The open skill with the fewest passed levels, at its recommended level (skills in catalog order on ties). */
function skillTarget(skills: SkillProgressView[], i18n: I18n): LearnTarget | null {
  let best: SkillProgressView | null = null;
  for (const s of skills) if (s.state === 'open' && s.next !== null && (!best || s.levels < best.levels)) best = s;
  return best?.next
    ? { kind: 'skill', skill: best.id, level: best.next, label: i18n._('Continue: {title}', { title: best.title }), title: best.title }
    : null;
}

function practiceTools(state: ProgressState, i18n: I18n): PracticeToolView[] {
  // Only data-dependent tools wait: weak spots need analyzed games to say anything.
  const games = Math.min(state.analyzedGames, WEAK_SPOTS_MIN_GAMES);
  const weakOpen = state.analyzedGames >= WEAK_SPOTS_MIN_GAMES;
  return [
    { id: 'puzzles', open: true, note: null },
    { id: 'drills', open: true, note: null },
    { id: 'training', open: true, note: null },
    {
      id: 'weak-spots',
      open: weakOpen,
      note: weakOpen ? null : i18n._('{games} of {total} games analyzed', { games, total: WEAK_SPOTS_MIN_GAMES }),
    },
    { id: 'openings', open: true, note: null },
  ];
}

/**
 * Everything the Learn home needs, from stored progress, with titles and notes in the player's language.
 * Pure, so the rules are tested without a database.
 */
export function buildOverview(state: ProgressState, locale: Locale = DEFAULT_LOCALE): LearnOverview {
  const t = translator(locale);
  const i18n = i18nFor(locale);
  const units = schoolView(state, t);
  const finished = units.every((u) => u.state === 'done');
  // Past the School (finished, or tested out with the placement check), Advanced training comes first.
  const advancedFirst = finished || state.placementPassed;
  const skills = skillsView(state, t);
  const passed = skills.reduce((sum, s) => sum + s.levels, 0);
  const lesson = lessonTarget(units, t, i18n);
  const skill = skillTarget(skills, i18n);
  return {
    school: { units, stars: units.reduce((sum, u) => sum + (u.stars ?? 0), 0), maxStars: SCHOOL_MAX_STARS, finished },
    next: advancedFirst ? (skill ?? lesson) : (lesson ?? skill),
    home: advancedFirst ? 'advanced' : 'school',
    advanced: { placementPassed: state.placementPassed, skills, trainingLevel: trainingLevel(passed) },
    practice: {
      tools: practiceTools(state, i18n),
      puzzleLevel: state.puzzleLevel,
      puzzleStreak: state.puzzleStreak,
      practiceStreak: state.practiceStreak,
    },
  };
}
