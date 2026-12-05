import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import type { LearnTarget, PracticeToolId, SkillColumn } from '@rok/shared';

/** Where a Continue target opens. Lesson and skill screens are their own routes. */
export function targetHref(target: LearnTarget): string {
  return target.kind === 'lesson' ? lessonHref(target.unit, target.lesson) : skillHref(target.skill, target.level);
}

export const lessonHref = (unit: string, lesson: string) => `/learn/school/${unit}/${lesson}`;
export const skillHref = (skill: string, level?: number) => `/learn/skills/${skill}${level ? `?level=${level}` : ''}`;

/** The Up next card's line: "One knight, two targets. 4 short steps, about 5 minutes." (the summary comes translated). */
export function upNextText(target: Extract<LearnTarget, { kind: 'lesson' }>): MessageDescriptor {
  const { summary, steps, minutes } = target;
  return msg`${summary} ${plural(steps, { one: '# short step', other: '# short steps' })}, ${plural(minutes, { one: 'about # minute', other: 'about # minutes' })}.`;
}

export const COLUMN_TITLES: Record<SkillColumn, MessageDescriptor> = {
  calculation: msg`Calculation`,
  strategy: msg`Strategy`,
  endgame: msg`Endgame theory`,
  openings: msg`Openings`,
};

export const PRACTICE: Record<PracticeToolId, { title: MessageDescriptor; text: MessageDescriptor; href: string }> = {
  puzzles: { title: msg`Puzzles`, text: msg`Find the winning move. Your level goes up as you solve them.`, href: '/learn/puzzles' },
  drills: {
    title: msg`Endgame drill`,
    text: msg`Checkmate a lone king against perfect defense, in as few moves as you can.`,
    href: '/learn/drills/queen-mate',
  },
  training: {
    title: msg`Training game`,
    text: msg`Play a bot while the coach checks for danger before every move.`,
    href: '/learn/training',
  },
  'weak-spots': {
    title: msg`Your weak spots`,
    text: msg`What your recent games say you should practice, and a plan for the week.`,
    href: '/learn/plan',
  },
  openings: { title: msg`Openings`, text: msg`Learn an opening move by move, then keep it fresh with reviews.`, href: '/learn/openings' },
};
