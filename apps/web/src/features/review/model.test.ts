import type { Classification, MoveReview } from '@rok/rules';
import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import {
  gradeFor,
  gradeTry,
  lineMoves,
  moveLabel,
  nextKeyPly,
  outcomeText,
  phaseGrades,
  type RetryOutcome,
  retryStars,
  retryTargets,
  timelineBand,
  topMoments,
  turningPoint,
} from './model';

/** A white-first game: even indexes are White's moves. */
function review(index: number, classification: Classification, drop = 0, accuracy = 100): MoveReview {
  return { index, uci: 'e2e4', color: index % 2 === 0 ? 'white' : 'black', classification, drop, accuracy };
}

describe('moveLabel', () => {
  it('numbers moves for both sides and Black-first games', () => {
    expect(moveLabel(0, 'white', 1, 'e4')).toBe('1. e4');
    expect(moveLabel(1, 'white', 1, 'e5')).toBe('1... e5');
    expect(moveLabel(60, 'white', 1, 'Re6')).toBe('31. Re6');
    expect(moveLabel(0, 'black', 20, 'Kg7')).toBe('20... Kg7');
    expect(moveLabel(1, 'black', 20, 'Re8+')).toBe('21. Re8+');
  });
});

describe('lineMoves', () => {
  it('numbers a line the way the chips show it', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 31';
    expect(lineMoves(fen, ['e1e8', 'g8h7?', 'x']).map((m) => m.label)).toEqual(['31.Re8#']);
    expect(lineMoves('4k3/8/8/8/8/8/4P3/4K3 b - - 0 20', ['e8d7', 'e2e4', 'd7d6']).map((m) => m.label)).toEqual([
      '20...Kd7',
      '21.e4',
      'Kd6',
    ]);
  });
});

describe('phaseGrades', () => {
  it('grades each phase of the game from that side’s accuracy', () => {
    const reviews = [
      review(0, 'best', 0, 95),
      review(1, 'best'),
      review(2, 'good', 0, 80),
      review(3, 'best'),
      review(4, 'blunder', 40, 30),
      review(5, 'best'),
    ];
    const phases = ['opening', 'opening', 'middle', 'middle', 'ending', 'ending'] as const;
    expect(phaseGrades(reviews, phases, 'white')).toEqual({ opening: 'A', middle: 'B', ending: 'F' });
  });

  it('leaves a phase without analyzed moves ungraded', () => {
    expect(phaseGrades([review(0, 'best'), null, null], ['opening', 'middle', 'ending'], 'white')).toEqual({
      opening: 'A',
      middle: null,
      ending: null,
    });
  });

  it('uses the same bands everywhere', () => {
    expect([85, 84.9, 75, 65, 50, 49].map(gradeFor)).toEqual(['A', 'B', 'B', 'C', 'D', 'F']);
  });
});

describe('errors', () => {
  const reviews = [
    review(0, 'best'),
    review(1, 'mistake', 22),
    review(2, 'inaccuracy', 12),
    review(3, 'best'),
    review(4, 'blunder', 45),
    review(5, 'blunder', 35),
    review(6, 'mistake', 25),
    null,
  ];

  it('finds the costliest one', () => {
    expect(turningPoint(reviews, 'white')?.index).toBe(4);
    expect(turningPoint([review(0, 'best')], 'white')).toBeNull();
  });

  it('jumps to the next key move, past inaccuracies', () => {
    expect(nextKeyPly(reviews, 'white', 0)).toBe(5);
    expect(nextKeyPly(reviews, 'white', 5)).toBe(7);
    expect(nextKeyPly(reviews, 'white', 7)).toBeNull();
    // Watching: both sides. The last book move comes first, whoever played it.
    expect(nextKeyPly(reviews, null, 0)).toBe(2);
    expect(nextKeyPly(reviews, 'white', 0, 4)).toBe(4);
  });

  it('shortlists the finds, then the costliest slips, in game order', () => {
    const all = [...reviews.slice(0, 7), review(7, 'great'), review(8, 'miss', 24), review(9, 'brilliant')];
    expect(topMoments(all, 4).map((r) => r.index)).toEqual([4, 5, 7, 9]);
  });

  it('retries mistakes, misses and blunders only, the costliest few, in game order', () => {
    expect(retryTargets(reviews, 'white').map((r) => r.index)).toEqual([4, 6]);
    const many = Array.from({ length: 14 }, (_, i) => review(i * 2, 'mistake', 20 + i));
    expect(retryTargets(many, 'white', 3).map((r) => r.index)).toEqual([22, 24, 26]);
  });
});

describe('gradeTry', () => {
  const known = { best: 'e1e8', played: 'e1e6' };

  it('passes the best move and fails the game move without the engine', () => {
    expect(gradeTry('e1e8', known)).toBe('pass');
    expect(gradeTry('e1e6', known)).toBe('fail');
  });

  it('asks the engine about anything else, then passes small losses', () => {
    expect(gradeTry('g1f1', known)).toBe('check');
    expect(gradeTry('g1f1', known, 4)).toBe('pass');
    expect(gradeTry('g1f1', known, 5)).toBe('fail');
  });
});

describe('retry results', () => {
  const fixed = (index: number, tries = 1): RetryOutcome => ({ index, kind: 'fixed', tries, uci: 'e2e4' });

  it('gives stars for the share fixed', () => {
    expect(retryStars([fixed(1), fixed(2), fixed(3)])).toBe(3);
    expect(retryStars([fixed(1), fixed(2), { index: 3, kind: 'shown' }])).toBe(2);
    expect(retryStars([fixed(1), { index: 2, kind: 'shown' }])).toBe(2);
    expect(retryStars([fixed(1), { index: 2, kind: 'shown' }, { index: 3, kind: 'skipped' }])).toBe(1);
    expect(retryStars([{ index: 2, kind: 'skipped' }])).toBe(0);
    expect(retryStars([])).toBe(0);
  });

  it('says how each one went', () => {
    expect(inEnglish(outcomeText(fixed(1, 2)))).toBe('Fixed on the second try');
    expect(inEnglish(outcomeText({ index: 1, kind: 'shown' }))).toBe('Shown');
  });
});

describe('timelineBand', () => {
  it('keeps a short game on one band', () => {
    expect(timelineBand(12, 16)).toBe(12);
  });

  it('never puts more tiles in a band than fit, so a long game wraps instead of squeezing them', () => {
    for (const columns of [17, 30, 46, 92]) {
      for (const fits of [5, 13, 16, 40]) expect(timelineBand(columns, fits)).toBeLessThanOrEqual(fits);
    }
  });

  it('splits the bands evenly', () => {
    // 17 full moves where 16 fit: bands of 9 and 8, not 16 and a lone tile.
    expect(timelineBand(17, 16)).toBe(9);
    expect(timelineBand(46, 16)).toBe(16);
  });
});
