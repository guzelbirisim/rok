import type { CourseStep } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { backIn, judgeCourseMove, moveChips, moveDrop, nextOwnPly, offBookText, popularRows, quizStars } from './trainer';

const step = (uci: string, san: string, number: string, own: boolean, extra: Partial<CourseStep> = {}): CourseStep => ({
  uci,
  san,
  number,
  own,
  text: own ? 'why' : null,
  popular: [],
  learned: false,
  ...extra,
});

const ITALIAN: CourseStep[] = [
  step('e2e4', 'e4', '1.', true),
  step('e7e5', 'e5', '1...', false),
  step('g1f3', 'Nf3', '2.', true),
  step('b8c6', 'Nc6', '2...', false),
  step('f1c4', 'Bc4', '3.', true, {
    popular: [
      { uci: 'f1b5', san: 'Bb5', name: 'Ruy Lopez', share: 40 },
      { uci: 'f1c4', san: 'Bc4', name: 'Italian Game', share: 30 },
      { uci: 'd2d4', san: 'd4', name: 'Scotch Game', share: 15 },
    ],
  }),
];

describe('moveChips', () => {
  it('shows the moves so far and the one to find, like the canvas', () => {
    expect(moveChips(ITALIAN, 4).map((c) => c.label)).toEqual(['1.e4', 'e5', '2.Nf3', 'Nc6', '3.?']);
    expect(moveChips(ITALIAN, 4).at(-1)?.current).toBe(true);
  });

  it('numbers a first Black move and shortens long lines', () => {
    expect(moveChips(ITALIAN, 1).map((c) => c.label)).toEqual(['1.e4', '1...?']);
    expect(moveChips(ITALIAN, 4, 3).map((c) => c.label)).toEqual(['…', 'Nc6', '3.?']);
  });
});

describe('judging a course move', () => {
  it('tells the course move, a popular other move and an off-book move apart', () => {
    const bc4 = ITALIAN[4] as CourseStep;
    expect(judgeCourseMove(bc4, 'f1c4')).toEqual({ kind: 'right' });
    expect(judgeCourseMove(bc4, 'f1b5')).toEqual({ kind: 'other', san: 'Bb5', name: 'Ruy Lopez' });
    expect(judgeCourseMove(bc4, 'h2h4')).toEqual({ kind: 'offbook' });
  });

  it('lists the course move first in "Popular here"', () => {
    expect(popularRows(ITALIAN[4] as CourseStep).map((r) => [r.san, r.course])).toEqual([
      ['Bc4', true],
      ['Bb5', false],
      ['d4', false],
    ]);
    expect(popularRows(ITALIAN[0] as CourseStep)).toEqual([{ uci: 'e2e4', san: 'e4', name: null, share: 0, course: true, color: 0 }]);
  });

  it('finds the next own move', () => {
    expect(nextOwnPly(ITALIAN, 1)).toBe(2);
    expect(nextOwnPly(ITALIAN, 2)).toBe(2);
    expect(nextOwnPly(ITALIAN, 5)).toBe(5);
  });
});

describe('Stockfish verdicts', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const black = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

  it('measures the win% a move gives away, for either side', () => {
    expect(moveDrop(start, { cp: 30 }, { cp: -30 })).toBe(0);
    expect(moveDrop(start, { cp: 30 }, { cp: 300 })).toBeGreaterThan(25);
    expect(moveDrop(black, { cp: -30 }, { cp: 400 })).toBeGreaterThan(25);
    expect(moveDrop(start, { cp: 0 }, { mate: 3 })).toBe(50);
  });

  it('words the verdict by the 8% threshold', () => {
    expect(inEnglish(offBookText('h4', 12.4, 'Bc4'))).toContain('about 12%');
    expect(inEnglish(offBookText('d3', 3, 'Bc4'))).toContain('playable');
  });

  it('counts quiz stars and review gaps', () => {
    expect([0, 1, 2, 5].map(quizStars)).toEqual([3, 2, 1, 1]);
    expect([0, 1, 3].map((d) => inEnglish(backIn(d)))).toEqual([
      'It comes back later today.',
      'It comes back tomorrow.',
      'It comes back in 3 days.',
    ]);
  });
});
