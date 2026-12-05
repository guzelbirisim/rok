import type { DangerItem } from '@rok/rules';
import type { PlanItemView } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { i18nIn } from '@/lib/i18n/testing';
import { dangerText } from './dangerText';
import { barTint, itemLook } from './planView';
import { dangerMarks } from './useDangerCheck';

const ok: DangerItem = { ok: true, say: { kind: 'no-checks' }, moves: ['a1a2'], squares: ['a2'] };
const bad = (moves: string[], squares: string[]): DangerItem => ({ ok: false, say: { kind: 'in-check' }, moves, squares });

describe('danger words', () => {
  it('words each line like the coach', async () => {
    const en = await i18nIn('en');
    const knight = { piece: 'knight', square: 'd5', san: 'Rxd5' } as const;
    expect(dangerText(en, { kind: 'can-be-taken', risks: [knight] })).toBe('Your knight on d5 can be taken: Rxd5 wins it.');
    expect(dangerText(en, { kind: 'can-be-taken', risks: [knight, { piece: 'rook', square: 'a1', san: 'Bxa1' }] })).toBe(
      'Your knight on d5 and your rook on a1 can be taken.',
    );
    expect(dangerText(en, { kind: 'checks', mine: ['Qxf7+'], theirs: ['Qh4+', 'Bb4+'] })).toBe(
      'You can check with Qxf7+. They could check with Qh4+ and Bb4+.',
    );
    expect(dangerText(en, { kind: 'threat', threat: { motif: 'fork', san: 'Nc2+', a: 'king', b: 'rook' } })).toBe(
      'They threaten Nc2+, forking your king and your rook.',
    );
  });
});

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

  it('describes and links each kind of item', async () => {
    const en = await i18nIn('en');
    const base = { minutes: 10, progress: 0, total: 10, done: false };
    const puzzles: PlanItemView = { kind: 'puzzles', theme: 'fork', count: 10, own: true, ...base };
    expect(itemLook(puzzles, en)).toEqual({
      title: 'Fork puzzles',
      sub: '10 puzzles · from your own games',
      href: '/learn/puzzles?theme=fork',
      cta: 'Start',
    });
    expect(itemLook({ ...puzzles, progress: 3 }, en).sub).toBe('10 puzzles · from your own games · 3 of 10 done');
    const training: PlanItemView = { kind: 'training', level: 4, ...base, total: 1 };
    expect(itemLook(training, en)).toEqual({
      title: 'Training game',
      sub: 'vs Improving bot, coach on',
      href: '/learn/training?level=4&plan=true',
      cta: 'Play',
    });
    const lesson: PlanItemView = { kind: 'lesson', unit: 'mates', lesson: 'back-rank', title: 'Back-rank mate', ...base, minutes: 4 };
    expect(itemLook(lesson, en)).toMatchObject({
      title: 'Lesson: Back-rank mate',
      sub: 'Chess school · 4 minutes',
      href: '/learn/school/mates/back-rank',
    });
  });
});
