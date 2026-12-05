import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { targetHref, upNextText } from './links';

const knightFork = {
  kind: 'lesson',
  unit: 'forks',
  lesson: 'knight-fork',
  label: 'Continue: Forks',
  title: 'The knight fork',
  summary: 'One knight, two targets.',
  steps: 4,
  minutes: 5,
} as const;

describe('learn links', () => {
  it('opens lessons and skill levels', () => {
    expect(targetHref(knightFork)).toBe('/learn/school/forks/knight-fork');
    expect(targetHref({ kind: 'skill', skill: 'guess', level: 2, label: 'Continue: Guess the move', title: 'Guess the move' })).toBe(
      '/learn/skills/guess?level=2',
    );
  });

  it('writes the Up next line as on the canvas', () => {
    expect(inEnglish(upNextText(knightFork))).toBe('One knight, two targets. 4 short steps, about 5 minutes.');
    expect(inEnglish(upNextText({ ...knightFork, steps: 1, minutes: 1 }))).toBe('One knight, two targets. 1 short step, about 1 minute.');
  });
});
