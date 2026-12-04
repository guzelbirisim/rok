import type { DangerItem } from '@rok/rules';
import type { PlanItemView } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { barTint, itemLook } from './planView';
import { dangerMarks } from './useDangerCheck';

const ok: DangerItem = { ok: true, text: '', moves: ['a1a2'], squares: ['a2'] };
const bad = (moves: string[], squares: string[]): DangerItem => ({ ok: false, text: '', moves, squares });

describe('danger marks', () => {
  it('draws only what failed, plus the idea', () => {
    const marks = dangerMarks(
      { checks: ok, captures: bad(['d1d5'], ['d5']), threats: bad(['d4c2'], ['c2', 'e1', 'd5']) },
      { fen: '', uci: 'h2h3', san: 'h3', reason: null },
    );
    expect(marks.arrows.map((a) => `${a.startSquare}${a.endSquare}`)).toEqual(['d1d5', 'd4c2', 'h2h3']);
    expect(marks.circles).toEqual(['d5', 'c2', 'e1']);
  });

  it('draws nothing while threats are still being looked for', () => {
    expect(dangerMarks({ checks: ok, captures: ok, threats: null }, null)).toEqual({ arrows: [], circles: [] });
  });
});

describe('plan view', () => {
  it('colors bars like the canvas', () => {
    expect([35, 42, 63, 70, 81].map(barTint)).toEqual(['danger', 'orange', 'star', 'primary', 'primary']);
  });

  it('describes and links each kind of item', () => {
    const base = { minutes: 10, progress: 0, total: 10, done: false };
    const puzzles: PlanItemView = { kind: 'puzzles', theme: 'fork', count: 10, own: true, ...base };
    expect(itemLook(puzzles)).toEqual({
      title: 'Fork puzzles',
      sub: '10 puzzles · from your own games',
      href: '/learn/puzzles?theme=fork',
      cta: 'Start',
    });
    expect(itemLook({ ...puzzles, progress: 3 }).sub).toBe('10 puzzles · from your own games · 3 of 10 done');
    const training: PlanItemView = { kind: 'training', level: 4, ...base, total: 1 };
    expect(itemLook(training)).toEqual({
      title: 'Training game',
      sub: 'vs Improving bot, coach on',
      href: '/learn/training?level=4&plan=true',
      cta: 'Play',
    });
    const lesson: PlanItemView = { kind: 'lesson', unit: 'mates', lesson: 'back-rank', title: 'Back-rank mate', ...base, minutes: 4 };
    expect(itemLook(lesson)).toMatchObject({
      title: 'Lesson: Back-rank mate',
      sub: 'Chess school · 4 minutes',
      href: '/learn/school/mates/back-rank',
    });
  });
});
