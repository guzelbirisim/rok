import type { SessionResult } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { waitOrSkip } from './finalPause';
import { badgeText, bughouseBoardOutcome, endedOnBoard, FINAL_PAUSE_MS, finalMarks } from './finalPosition';

const win = (reason: string): SessionResult => ({ kind: 'win', winners: ['white'], reason });
const draw = (reason: string): SessionResult => ({ kind: 'draw', winners: [], reason });

describe('endedOnBoard', () => {
  it.each([
    ['standard', win('checkmate'), true],
    ['standard', draw('stalemate'), true],
    ['standard', draw('threefold'), true],
    ['standard', draw('fifty-move'), true],
    ['standard', draw('insufficient'), true],
    ['standard', win('resign'), false],
    ['standard', win('timeout'), false],
    ['standard', win('abandoned'), false],
    ['standard', draw('agreement'), false],
    ['handbrain', win('checkmate'), true],
    ['handbrain', win('resign'), false],
    ['bughouse', win('checkmate'), true],
    ['bughouse', win('timeout'), false],
    ['fourplayer', win('king-captured'), true],
    ['fourplayer', win('claim'), false],
    ['chaos', win('explosion'), true],
    ['chaos', win('king-of-the-hill'), true],
    ['chaos', win('three-checks'), true],
    ['chaosffa', win('last-standing'), true],
    ['chaosffa', win('resign'), false],
  ] as const)('%s ending by %o: %s', (mode, result, expected) => {
    expect(endedOnBoard({ mode, result, game: null })).toBe(expected);
  });

  it('never pauses for an abort or a game still on', () => {
    expect(endedOnBoard({ mode: 'standard', result: { kind: 'aborted', winners: [], reason: 'checkmate' }, game: null })).toBe(false);
    expect(endedOnBoard({ mode: 'standard', result: null, game: null })).toBe(false);
  });

  it('reads a simul from its boards, since its reason is the score line', () => {
    const simul = (...terminations: string[]) => ({
      mode: 'simul',
      result: win('Host 2 – 1'),
      game: { boards: terminations.map((termination) => ({ outcome: { result: '1-0', termination } })) },
    });
    expect(endedOnBoard(simul('resign', 'checkmate'))).toBe(true);
    expect(endedOnBoard(simul('resign', 'timeout'))).toBe(false);
  });
});

describe('badgeText', () => {
  it('names the ending in a few words, with a fallback for unknown reasons', () => {
    expect(inEnglish(badgeText('checkmate'))).toBe('Checkmate');
    expect(inEnglish(badgeText('explosion'))).toBe('Boom!');
    expect(inEnglish(badgeText('Host 2 – 1'))).toBe('Game over');
  });
});

/** Matches a badge descriptor by its English text. */
const inEnglishIs = (text: string) => ({
  asymmetricMatch: (d: Parameters<typeof inEnglish>[0]) => inEnglish(d) === text,
  toString: () => text,
});

describe('finalMarks', () => {
  // Fool's mate: white's king on e1 is mated, black's king on e8 won.
  const FOOLS_MATE = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';

  it('glows the mated king red and the winner gold, with the badge on the mated king', () => {
    expect(finalMarks(FOOLS_MATE, { result: '0-1', termination: 'checkmate' })).toEqual({
      glows: [
        { square: 'e1', tone: 'loss' },
        { square: 'e8', tone: 'win' },
      ],
      badge: { square: 'e1', text: inEnglishIs('Checkmate'), tone: 'loss' },
    });
  });

  it('puts a neutral badge on a resigning king without the red glow', () => {
    expect(finalMarks(FOOLS_MATE, { result: '1-0', termination: 'resign' })).toEqual({
      glows: [{ square: 'e1', tone: 'win' }],
      badge: { square: 'e8', text: inEnglishIs('Resigned'), tone: 'draw' },
    });
  });

  it('pins a stalemate badge on the stalemated king and other draws to the middle', () => {
    const stalemate = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    expect(finalMarks(stalemate, { result: '1/2-1/2', termination: 'stalemate' })?.badge).toEqual({
      square: 'h8',
      text: inEnglishIs('Stalemate'),
      tone: 'draw',
    });
    expect(finalMarks(stalemate, { result: '1/2-1/2', termination: 'threefold' })).toEqual({
      glows: [],
      badge: { square: null, text: inEnglishIs('Repetition'), tone: 'draw' },
    });
  });

  it('draws nothing while the game is on or after an abort', () => {
    expect(finalMarks(FOOLS_MATE, null)).toBeNull();
    expect(finalMarks(FOOLS_MATE, { result: null, termination: 'aborted' })).toBeNull();
  });
});

describe('bughouseBoardOutcome', () => {
  it('gives the result to the board where it ended, in that board colors', () => {
    expect(bughouseBoardOutcome({ winner: 'team1', board: 'a', reason: 'checkmate' }, 'a')).toEqual({
      result: '1-0',
      termination: 'checkmate',
    });
    expect(bughouseBoardOutcome({ winner: 'team1', board: 'b', reason: 'checkmate' }, 'b')).toEqual({
      result: '0-1',
      termination: 'checkmate',
    });
    expect(bughouseBoardOutcome({ winner: 'team2', board: 'b', reason: 'timeout' }, 'b')).toEqual({
      result: '1-0',
      termination: 'timeout',
    });
  });

  it('leaves the partner board and aborted games unmarked', () => {
    expect(bughouseBoardOutcome({ winner: 'team1', board: 'a', reason: 'checkmate' }, 'b')).toBeNull();
    expect(bughouseBoardOutcome({ winner: null, board: 'a', reason: 'aborted' }, 'a')).toBeNull();
    expect(bughouseBoardOutcome(null, 'a')).toBeNull();
  });
});

describe('waitOrSkip', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('finishes once after the pause', () => {
    const target = new EventTarget();
    const done = vi.fn();
    waitOrSkip(target, FINAL_PAUSE_MS, done);
    vi.advanceTimersByTime(FINAL_PAUSE_MS - 1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    target.dispatchEvent(new Event('pointerdown'));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('finishes at the first tap or key press, and not again when the time is up', () => {
    for (const type of ['pointerdown', 'keydown']) {
      const target = new EventTarget();
      const done = vi.fn();
      waitOrSkip(target, FINAL_PAUSE_MS, done);
      vi.advanceTimersByTime(500);
      target.dispatchEvent(new Event(type));
      target.dispatchEvent(new Event(type));
      vi.advanceTimersByTime(FINAL_PAUSE_MS);
      expect(done).toHaveBeenCalledTimes(1);
    }
  });

  it('keeps the final position visible when flipping, without extending the pause', () => {
    const target = new EventTarget();
    const done = vi.fn();
    waitOrSkip(target, FINAL_PAUSE_MS, done);
    vi.advanceTimersByTime(500);
    target.dispatchEvent(Object.assign(new Event('keydown'), { key: 'f' }));
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FINAL_PAUSE_MS - 500);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('does nothing once cancelled', () => {
    const target = new EventTarget();
    const done = vi.fn();
    const cancel = waitOrSkip(target, FINAL_PAUSE_MS, done);
    cancel();
    target.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(FINAL_PAUSE_MS);
    expect(done).not.toHaveBeenCalled();
  });
});
