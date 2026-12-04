import type { LearnTarget, PracticeToolId, SkillColumn } from '@rok/shared';

/** Where a Continue target opens. Lesson and skill screens are their own routes. */
export function targetHref(target: LearnTarget): string {
  return target.kind === 'lesson' ? lessonHref(target.unit, target.lesson) : skillHref(target.skill, target.level);
}

export const lessonHref = (unit: string, lesson: string) => `/learn/school/${unit}/${lesson}`;
export const skillHref = (skill: string, level?: number) => `/learn/skills/${skill}${level ? `?level=${level}` : ''}`;

/** The Up next card's line: "One knight, two targets. 4 short steps, about 5 minutes." */
export function upNextText(target: Extract<LearnTarget, { kind: 'lesson' }>): string {
  const steps = `${target.steps} short ${target.steps === 1 ? 'step' : 'steps'}`;
  const minutes = `about ${target.minutes} ${target.minutes === 1 ? 'minute' : 'minutes'}`;
  return `${target.summary} ${steps}, ${minutes}.`;
}

export const COLUMN_TITLES: Record<SkillColumn, string> = {
  calculation: 'Calculation',
  strategy: 'Strategy',
  endgame: 'Endgame theory',
  openings: 'Openings',
};

export const PRACTICE: Record<PracticeToolId, { title: string; text: string; href: string }> = {
  puzzles: { title: 'Puzzles', text: 'Find the winning move. Your level goes up as you solve them.', href: '/learn/puzzles' },
  drills: {
    title: 'Endgame drill',
    text: 'Checkmate a lone king against perfect defense, in as few moves as you can.',
    href: '/learn/drills/queen-mate',
  },
  training: { title: 'Training game', text: 'Play a bot while the coach checks for danger before every move.', href: '/learn/training' },
  'weak-spots': {
    title: 'Your weak spots',
    text: 'What your recent games say you should practice, and a plan for the week.',
    href: '/learn/plan',
  },
  openings: { title: 'Openings', text: 'Learn an opening move by move, then keep it fresh with reviews.', href: '/learn/openings' },
};
