import { describe, expect, it } from 'vitest';
import { i18nIn, inEnglish } from '@/lib/i18n/testing';
import { attemptOutcome, endingText, formatCountdown, formatDuration, questTime, shareLine } from './daily';

const en = await i18nIn('en');

describe('formatDuration', () => {
  it('shows minutes and seconds, hours when needed', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(252_999)).toBe('4:12');
    expect(formatDuration(3_723_000)).toBe('1:02:03');
  });
});

describe('formatCountdown', () => {
  it('keeps the two biggest units', () => {
    expect(formatCountdown(en, 5 * 3_600_000 + 12 * 60_000 + 5_000)).toBe('5h 12m');
    expect(formatCountdown(en, 12 * 60_000 + 30_000)).toBe('12m 30s');
    expect(formatCountdown(en, 44_100)).toBe('45s');
    expect(formatCountdown(en, -5)).toBe('0s');
  });
});

describe('questTime', () => {
  it('stops at your move while the bot answers instead of dropping back', () => {
    const base = { timeMs: 10_000, playing: true, turnStarted: 1_000 };
    expect(questTime({ ...base, now: 6_000, movedAt: null })).toBe(15_000);
    expect(questTime({ ...base, now: 9_000, movedAt: 4_000 })).toBe(13_000);
    expect(questTime({ ...base, playing: false, now: 9_000, movedAt: null })).toBe(10_000);
  });
});

describe('endingText', () => {
  it('says how it ended', () => {
    expect(inEnglish(endingText('computer-resigned'))).toBe('The bot gave up!');
    expect(inEnglish(endingText('move-limit'))).toBe('Out of moves');
  });
});

describe('attemptOutcome', () => {
  it('turns a finished quest into the board result for its marks', () => {
    expect(attemptOutcome({ status: 'won', ending: 'checkmate', termination: 'checkmate', color: 'black' })).toEqual({
      result: '0-1',
      termination: 'checkmate',
    });
    expect(attemptOutcome({ status: 'failed', ending: 'checkmated', termination: 'checkmate', color: 'white' })).toEqual({
      result: '0-1',
      termination: 'checkmate',
    });
    expect(attemptOutcome({ status: 'failed', ending: 'draw', termination: 'stalemate', color: 'white' })).toEqual({
      result: '1/2-1/2',
      termination: 'stalemate',
    });
  });

  it('has nothing to mark while playing or when the moves ran out', () => {
    expect(attemptOutcome({ status: 'playing', ending: null, termination: null, color: 'white' })).toBeNull();
    expect(attemptOutcome({ status: 'failed', ending: 'move-limit', termination: 'move-limit', color: 'white' })).toBeNull();
  });
});

describe('shareLine', () => {
  it('formats wins with stars, time and streak, and fails by how they ended', () => {
    const base = { number: 4, playerMoves: 23, timeMs: 252_000, stars: 0 as const };
    expect(shareLine(en, { ...base, status: 'won', ending: 'checkmate', stars: 3 }, 3)).toBe(
      'Rok daily quest #4 ⭐⭐⭐ Cleared in 23 moves · 4:12 🔥3',
    );
    expect(shareLine(en, { ...base, playerMoves: 41, status: 'won', ending: 'computer-resigned', stars: 1 }, 0)).toBe(
      'Rok daily quest #4 ⭐☆☆ Cleared in 41 moves · 4:12',
    );
    // A win the safety net helped shows the stars it earned, not the ones its move count would.
    expect(shareLine(en, { ...base, playerMoves: 12, status: 'won', ending: 'checkmate', stars: 2 }, 0)).toBe(
      'Rok daily quest #4 ⭐⭐☆ Cleared in 12 moves · 4:12',
    );
    expect(shareLine(en, { ...base, playerMoves: 1, status: 'failed', ending: 'checkmated' }, 3)).toBe(
      'Rok daily quest #4 ❌ Lost in 1 move',
    );
    expect(shareLine(en, { ...base, status: 'failed', ending: 'move-limit' }, 0)).toBe('Rok daily quest #4 ❌ Out of moves (60)');
    expect(shareLine(en, { ...base, status: 'playing', ending: null }, 0)).toBeNull();
  });
});
