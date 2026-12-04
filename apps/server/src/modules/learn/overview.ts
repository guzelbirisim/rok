import { filledBars, skillLock, trainingLevel, unitStars } from '@rok/rules';
import {
  type LearnOverview,
  type LearnTarget,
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
/** The endgame drills open after this unit (decision 5). */
const DRILLS_AFTER_UNIT = 'mates';

function schoolView(state: ProgressState): UnitProgressView[] {
  let unlocked = true;
  return SCHOOL.map((unit) => {
    const lessonStars = unit.lessons.map((l) => state.stars.get(schoolItemId(unit.id, l.id)) ?? 0);
    const done = lessonStars.filter((s) => s >= 1).length;
    const finished = done === unit.lessons.length;
    const open = unlocked;
    unlocked = open && finished;
    const firstOpen = lessonStars.findIndex((s) => s < 1);
    return {
      id: unit.id,
      title: unit.title,
      piece: unit.piece,
      state: finished ? 'done' : open ? 'current' : 'locked',
      done,
      total: unit.lessons.length,
      stars: unitStars(lessonStars),
      lessons: unit.lessons.map((l, i) => ({
        id: l.id,
        title: l.title,
        checkpoint: !!l.checkpoint,
        state: (lessonStars[i] ?? 0) >= 1 ? 'done' : open && i === firstOpen ? 'next' : 'locked',
        stars: lessonStars[i] ?? 0,
      })),
    };
  });
}

function skillsView(state: ProgressState, open: boolean): SkillProgressView[] {
  const bars = new Map(
    SKILLS.map((s) => [
      s.id,
      filledBars(Array.from({ length: SKILL_LEVELS }, (_, i) => i + 1).filter((n) => state.passed.has(skillItemId(s.id, n)))),
    ]),
  );
  return SKILLS.map((s) => {
    const column = SKILLS.filter((o) => o.column === s.column && o.index < s.index).map((o) => bars.get(o.id) ?? 0);
    return { id: s.id, title: s.title, column: s.column, index: s.index, levels: bars.get(s.id) ?? 0, state: skillLock(s, open, column) };
  });
}

function nextTarget(units: UnitProgressView[], skills: SkillProgressView[]): LearnTarget | null {
  const unit = units.find((u) => u.state === 'current');
  if (unit) {
    const catalogUnit = SCHOOL.find((u) => u.id === unit.id);
    const lesson = catalogUnit?.lessons.find((l) => unit.lessons.find((v) => v.id === l.id)?.state === 'next');
    if (catalogUnit && lesson)
      return {
        kind: 'lesson',
        unit: unit.id,
        lesson: lesson.id,
        label: `Continue: ${unit.title}`,
        title: lesson.title,
        summary: lesson.summary,
        steps: lesson.steps,
        minutes: lesson.minutes,
      };
  }
  let best: SkillProgressView | null = null;
  for (const s of skills) if (s.state === 'open' && s.levels < SKILL_LEVELS && (!best || s.levels < best.levels)) best = s;
  return best ? { kind: 'skill', skill: best.id, level: best.levels + 1, label: `Continue: ${best.title}`, title: best.title } : null;
}

function practiceTools(state: ProgressState, units: UnitProgressView[]): PracticeToolView[] {
  const drillsOpen = units.find((u) => u.id === DRILLS_AFTER_UNIT)?.state === 'done';
  const games = Math.min(state.analyzedGames, WEAK_SPOTS_MIN_GAMES);
  const weakOpen = state.analyzedGames >= WEAK_SPOTS_MIN_GAMES;
  return [
    { id: 'puzzles', open: true, note: null },
    { id: 'drills', open: drillsOpen, note: drillsOpen ? null : 'Finish Checkmate patterns to open' },
    { id: 'training', open: true, note: null },
    { id: 'weak-spots', open: weakOpen, note: weakOpen ? null : `${games} of ${WEAK_SPOTS_MIN_GAMES} games analyzed` },
    { id: 'openings', open: true, note: null },
  ];
}

/** Everything the Learn home needs, from stored progress. Pure, so the rules are tested without a database. */
export function buildOverview(state: ProgressState): LearnOverview {
  const units = schoolView(state);
  const finished = units.every((u) => u.state === 'done');
  const open = finished || state.placementPassed;
  const skills = skillsView(state, open);
  const bars = skills.reduce((sum, s) => sum + s.levels, 0);
  return {
    school: { units, stars: units.reduce((sum, u) => sum + (u.stars ?? 0), 0), maxStars: SCHOOL_MAX_STARS, finished },
    next: nextTarget(units, skills),
    home: open ? 'advanced' : 'school',
    advanced: { open, placementPassed: state.placementPassed, skills, trainingLevel: trainingLevel(bars) },
    practice: {
      tools: practiceTools(state, units),
      puzzleLevel: state.puzzleLevel,
      puzzleStreak: state.puzzleStreak,
      practiceStreak: state.practiceStreak,
    },
  };
}
