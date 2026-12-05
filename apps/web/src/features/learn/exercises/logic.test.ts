import type { ThreatOption } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { growReserve, guessCaption, moveChips, playHeld, positionAt, storedReserve, threatProgress } from './logic';

const opt = (threat: boolean): ThreatOption => ({ san: 'x', uci: 'a1a2', caption: 'x', threat, why: '' });

describe('exercise logic', () => {
  it('numbers move chips like the canvas', () => {
    expect(moveChips(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])).toEqual(['1.e4', 'e5', '2.Nf3', 'Nc6', '3.Bb5', 'a6']);
  });

  it('finds the position before a ply', () => {
    const at = positionAt(['e4', 'e5', 'Nf3'], 2);
    expect(at.fen).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    expect(at.last).toEqual({ from: 'e7', to: 'e5' });
  });

  it('captions guesses as on screen 12', () => {
    expect(inEnglish(guessCaption({ points: 5, label: 'exact' }, 'Qb3', 'Morphy', true))).toBe('Exactly what Morphy played');
    expect(inEnglish(guessCaption({ points: 5, label: 'exact' }, 'Bc4', 'Morphy', false))).toBe('Matched');
    expect(inEnglish(guessCaption({ points: 2, label: 'close' }, 'Qxf3', 'Morphy', false))).toBe('Close: Morphy played Qxf3');
    expect(inEnglish(guessCaption({ points: 0, label: 'miss' }, 'Nf3', null, false))).toBe('Not quite: the game went Nf3');
  });

  it('finishes the threat finder once every threat is found, clean only without distractors', () => {
    const options = [opt(true), opt(true), opt(false), opt(false)];
    expect(threatProgress(options, new Set([0]))).toEqual({ found: 1, total: 2, done: false, clean: true });
    expect(threatProgress(options, new Set([0, 1]))).toEqual({ found: 2, total: 2, done: true, clean: true });
    expect(threatProgress(options, new Set([2, 0, 1]))).toMatchObject({ done: true, clean: false });
  });

  it('holds a played structure within the allowed drop', () => {
    expect(playHeld(30, -20, 50)).toBe(true);
    expect(playHeld(30, -21, 50)).toBe(false);
  });
});

describe('storedReserve', () => {
  it('starts over once the phone tab bar hides', () => {
    // Pawn structures at 390x780: the first fit counted the tab bar, which the screen hides right after,
    // and the board stayed at 160px with a third of the window empty.
    const fit = { screen: undefined, chromeHidden: false, reserve: 620 };
    expect(storedReserve(fit, undefined, false, 150)).toBe(620);
    expect(storedReserve(fit, undefined, true, 150)).toBe(150);
    expect(storedReserve(fit, 'next question', false, 150)).toBe(150);
  });
});

describe('growReserve', () => {
  const base = { viewport: 780, tried: null, minBoard: 140 };

  /** A phone page: the board is min(column, viewport - reserve) wide and `rest` px of other content stack under it. */
  function settle(column: number, rest: number, viewport = 780) {
    let reserve = 150;
    let tried: number | null = null;
    for (let renders = 1; renders <= 50; renders++) {
      const board = Math.min(column, Math.max(160, viewport - reserve));
      const overflow = board + rest - viewport;
      const next = growReserve(reserve, { overflow, viewport, board, tried, minBoard: 140 });
      if (next === reserve) return { reserve, board, overflow, renders };
      tried = overflow;
      reserve = next;
    }
    throw new Error('the reserve never settled');
  }

  it('fits a width-limited phone board in one grow, not one render per overflowing px', () => {
    // Pawn structures at 390x780: "checking the position" wrapped onto a second line and the page overflowed
    // by a few px while the board was limited by the phone's width. Growing by the overflow per render needed
    // dozens of nested renders and React threw "Maximum update depth exceeded".
    const fit = settle(358, 426);
    expect(fit.overflow).toBeLessThanOrEqual(0);
    expect(fit.board).toBe(354);
    expect(fit.renders).toBe(2);
  });

  it('jumps past the slack of a board limited by its width', () => {
    expect(growReserve(150, { ...base, overflow: 4, board: 358 })).toBe(426);
  });

  it('stops when the last grow did not reduce the overflow', () => {
    expect(growReserve(426, { ...base, overflow: 4, board: 354, tried: 4 })).toBe(426);
    expect(growReserve(426, { ...base, overflow: 2, board: 354, tried: 4 })).toBe(428);
  });

  it('never shrinks, and keeps the smallest board', () => {
    expect(growReserve(300, { ...base, overflow: 0, board: 358 })).toBe(300);
    expect(growReserve(300, { ...base, overflow: 900, board: 358 })).toBe(640);
  });

  it('settles at 360x640 with content that is not the board', () => {
    // The rest alone is taller than the window: the board goes to its smallest and the reserve stops there.
    const fit = settle(328, 700, 640);
    expect(fit.reserve).toBe(500);
    expect(fit.renders).toBeLessThanOrEqual(3);
  });
});
