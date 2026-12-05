import type { LessonStep } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { collectFen, judgeMove, playerStart, playUci, resultStars, sideToMove, termIn } from './lessonLogic';

const fork: Extract<LessonStep, { kind: 'move' }> = {
  kind: 'move',
  fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
  line: ['d5c7', 'e8d7', 'c7a8'],
  text: '',
  hint: '',
  wrong: { d5f6: 'Only check.' },
  done: '',
};

describe('judgeMove', () => {
  it('accepts the line move and returns the new position', () => {
    const v = judgeMove(fork, 0, fork.fen, 'd5c7');
    expect(v).toEqual({ ok: true, fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 1 1' });
  });

  it('explains a known wrong move and stays quiet for others', () => {
    expect(judgeMove(fork, 0, fork.fen, 'd5f6')).toEqual({ ok: false, why: 'Only check.' });
    expect(judgeMove(fork, 0, fork.fen, 'd5b6')).toEqual({ ok: false, why: null });
  });

  it('judges later plies against the line', () => {
    const fen = playUci(playUci(fork.fen, 'd5c7') ?? '', 'e8d7') ?? '';
    expect(judgeMove(fork, 2, fen, 'c7a8').ok).toBe(true);
    expect(judgeMove(fork, 2, fen, 'c7e6').ok).toBe(false);
  });

  it('takes any mate when the step allows it', () => {
    const mate: Extract<LessonStep, { kind: 'move' }> = {
      ...fork,
      fen: '1k6/8/1K6/8/8/8/8/6Q1 w - - 0 1',
      line: ['g1g8'],
      accept: 'any-mate',
      wrong: {},
    };
    expect(judgeMove(mate, 0, mate.fen, 'g1g8').ok).toBe(true);
    expect(judgeMove({ ...mate, line: ['g1b1'] }, 0, mate.fen, 'g1g8').ok).toBe(true);
    expect(judgeMove(mate, 0, mate.fen, 'g1g3').ok).toBe(false);
  });

  it('rejects illegal input', () => {
    expect(judgeMove(fork, 0, fork.fen, 'a1a2')).toEqual({ ok: false, why: null });
    expect(playUci(fork.fen, 'a1a2')).toBeNull();
  });
});

describe('resultStars', () => {
  it('takes a star per mistake in lessons, never below 1', () => {
    expect([0, 1, 2, 5].map((m) => resultStars('lesson', m, 0))).toEqual([3, 2, 1, 1]);
  });

  it('counts clean puzzles in checkpoints', () => {
    expect([6, 5, 4, 3].map((s) => resultStars('checkpoint', 0, s))).toEqual([3, 2, 1, 0]);
  });
});

describe('collectFen', () => {
  it('places the lone piece and the blockers', () => {
    expect(collectFen('N', 'b1')).toBe('8/8/8/8/8/8/8/1N6 w - - 0 1');
    expect(collectFen('R', 'b2', ['b5'])).toBe('8/8/8/1P6/8/8/1R6/8 w - - 0 1');
  });
});

describe('playerStart', () => {
  it('plays the setup move and marks it as the last move', () => {
    const step = { ...fork, fen: 'r3k3/p7/8/3N4/8/8/8/4K3 b - - 0 1', setup: 'a7a6' };
    expect(playerStart(step)).toEqual({
      fen: 'r3k3/8/p7/3N4/8/8/8/4K3 w - - 0 2',
      lastMove: { from: 'a7', to: 'a6' },
    });
  });

  it('starts from the step position without a setup move', () => {
    expect(playerStart(fork)).toEqual({ fen: fork.fen, lastMove: null });
  });
});

it('reads the side to move', () => {
  expect(sideToMove('8/8/8/8/8/8/8/8 b - - 0 1')).toBe('black');
  expect(sideToMove(fork.fen)).toBe('white');
});

it('finds chess words, Turkish ones too', () => {
  expect(termIn('a royal fork wins the rook', 'fork')).toBe(true);
  expect(termIn('two forks at once', 'fork')).toBe(true);
  expect(termIn('a pitchfork', 'fork')).toBe(false);
  // `\b` never matched before ş: the definitions for "şah" and "şah mat" didn't show in Turkish.
  expect(termIn('bu bir şah mat', 'şah mat')).toBe(true);
  expect(termIn('kale ile şah çek', 'şah')).toBe(true);
  expect(termIn('padişah', 'şah')).toBe(false);
});
