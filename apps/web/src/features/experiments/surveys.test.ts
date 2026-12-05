import { SURVEY_GAP_MS } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { safeStorage } from '@/lib/storage';
import { pickSurvey, SURVEY_ASKED_KEY, surveyClock } from './surveys';

const NOW = 1_800_000_000_000;
const DAY = 24 * 3600 * 1000;

function memoryStorage(blocked = false): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      if (blocked) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
}

describe('pickSurvey', () => {
  it('asks only rooms sampled for a survey, and only at its moment', () => {
    expect(pickSurvey(['gameFeel'], 'game', null, NOW)).toBe('gameFeel');
    expect(pickSurvey([], 'game', null, NOW)).toBeNull();
    expect(pickSurvey(['gameFeel'], 'lesson', null, NOW)).toBeNull();
  });

  it('asks a device at most once in 7 days', () => {
    expect(pickSurvey(['gameFeel'], 'game', NOW - DAY, NOW)).toBeNull();
    expect(pickSurvey(['gameFeel'], 'game', NOW - SURVEY_GAP_MS + 1, NOW)).toBeNull();
    expect(pickSurvey(['gameFeel'], 'game', NOW - SURVEY_GAP_MS, NOW)).toBe('gameFeel');
    // A clock set back must not lock surveys out for good.
    expect(pickSurvey(['gameFeel'], 'game', NOW + DAY, NOW)).toBe('gameFeel');
  });
});

describe('surveyClock', () => {
  it('remembers the last ask on the device', () => {
    const storage = memoryStorage();
    surveyClock(safeStorage(() => storage)).markAsked(NOW);
    // A new page load reads it back.
    expect(surveyClock(safeStorage(() => storage)).askedAt()).toBe(NOW);
    expect(storage.getItem(SURVEY_ASKED_KEY)).toBe(String(NOW));
  });

  it('still caps this visit when storage is blocked, and ignores junk', () => {
    const clock = surveyClock(safeStorage(() => memoryStorage(true)));
    expect(clock.askedAt()).toBeNull();
    clock.markAsked(NOW);
    expect(clock.askedAt()).toBe(NOW);
    const junk = memoryStorage();
    junk.setItem(SURVEY_ASKED_KEY, 'soon');
    expect(surveyClock(safeStorage(() => junk)).askedAt()).toBeNull();
  });
});
