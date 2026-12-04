import { describe, expect, it } from 'vitest';
import { allLearnItemIds, parseLearnItem, SCHOOL, SCHOOL_MAX_STARS, SKILLS, UNIT_IDS } from './catalog';

describe('Learn catalog', () => {
  it('has unique ids everywhere', () => {
    const ids = allLearnItemIds();
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(SKILLS.map((s) => s.id)).size).toBe(SKILLS.length);
    for (const unit of SCHOOL) expect(new Set(unit.lessons.map((l) => l.id)).size).toBe(unit.lessons.length);
  });

  it('matches the content plan: 6 units of 6, 31 taught lessons and 5 checkpoints, 18 stars', () => {
    expect(SCHOOL.map((u) => u.id)).toEqual([...UNIT_IDS]);
    expect(SCHOOL.every((u) => u.lessons.length === 6)).toBe(true);
    const lessons = SCHOOL.flatMap((u) => u.lessons);
    expect(lessons.filter((l) => !l.checkpoint)).toHaveLength(31);
    expect(lessons.filter((l) => l.checkpoint)).toHaveLength(5);
    expect(SCHOOL[0]?.lessons.some((l) => l.checkpoint)).toBe(false);
    expect(SCHOOL_MAX_STARS).toBe(18);
  });

  it('has four columns of four skills, five of them coming later', () => {
    for (const column of ['calculation', 'strategy', 'endgame', 'openings'])
      expect(SKILLS.filter((s) => s.column === column).map((s) => s.index)).toEqual([1, 2, 3, 4]);
    expect(SKILLS.filter((s) => s.later).map((s) => s.title)).toEqual([
      'Calculate 3 moves deep',
      'Making a plan',
      'Bishop vs knight',
      'Typical middlegames',
      'Gambits',
    ]);
  });

  it('parses every valid id and rejects the rest', () => {
    for (const id of allLearnItemIds()) expect(parseLearnItem(id)).not.toBeNull();
    expect(parseLearnItem('school/forks/knight-fork')).toEqual({ kind: 'school', unit: 'forks', lesson: 'knight-fork' });
    expect(parseLearnItem('skill/visualize/5')).toEqual({ kind: 'skill', skill: 'visualize', level: 5 });
    for (const bad of [
      'school/forks',
      'school/forks/nope',
      'school/nope/knight-fork',
      'skill/visualize/0',
      'skill/visualize/6',
      'skill/visualize/02',
      'skill/gambits/1',
      'drill/nope',
      'opening/italian/x',
      'nope',
      '',
    ])
      expect(parseLearnItem(bad)).toBeNull();
  });
});
