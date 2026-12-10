import { describe, expect, it } from 'vitest';
import { type SafeStorage, safeStorage } from '@/lib/storage';
import {
  CARD_KEY,
  type CardState,
  cardAllowed,
  DISMISS_MS,
  FIRST_WIN_FRESH_MS,
  isFirstWin,
  JOINED_MS,
  markDismissed,
  markJoined,
  markShown,
  readCardState,
  writeCardState,
} from './joinCard';

const NOW = new Date(2026, 11, 10, 12).getTime();
const DAY = 24 * 3600_000;
const PLACES = ['first_win', 'quest', 'you', 'whats_new'] as const;

function memoryStore(): SafeStorage {
  const map = new Map<string, string>();
  return safeStorage(
    () =>
      ({
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => void map.set(k, v),
        removeItem: (k: string) => void map.delete(k),
      }) as Storage,
  );
}

describe('community invite rules', () => {
  it('shows everywhere on a fresh device for non-members and when Discord could not say', () => {
    for (const place of PLACES) {
      expect(cardAllowed(place, {}, 'not_member', NOW)).toBe(true);
      expect(cardAllowed(place, {}, 'unknown', NOW)).toBe(true);
    }
  });

  it('hides everywhere for members and while the answer is loading', () => {
    for (const place of PLACES) {
      expect(cardAllowed(place, {}, 'member', NOW)).toBe(false);
      expect(cardAllowed(place, {}, 'loading', NOW)).toBe(false);
    }
  });

  it('shows the first-win card once', () => {
    const shown = markShown({}, 'first_win', NOW).state;
    expect(cardAllowed('first_win', shown, 'not_member', NOW + 365 * DAY)).toBe(false);
    // Other places don't use it up.
    expect(cardAllowed('first_win', markShown({}, 'quest', NOW).state, 'not_member', NOW)).toBe(true);
  });

  it('hides it for 14 days after a dismissal, except the You row, and ends the first-win card for good', () => {
    const state = markDismissed({}, NOW);
    for (const place of ['quest', 'whats_new', 'first_win'] as const) {
      expect(cardAllowed(place, state, 'not_member', NOW + DISMISS_MS - 1)).toBe(false);
    }
    expect(cardAllowed('quest', state, 'not_member', NOW + DISMISS_MS)).toBe(true);
    expect(cardAllowed('whats_new', state, 'not_member', NOW + DISMISS_MS)).toBe(true);
    expect(cardAllowed('first_win', state, 'not_member', NOW + 365 * DAY)).toBe(false);
    expect(cardAllowed('you', state, 'not_member', NOW)).toBe(true);
    expect(cardAllowed('you', state, 'member', NOW)).toBe(false);
  });

  it('hides it everywhere for 30 days after Join', () => {
    const state = markJoined({}, NOW);
    for (const place of PLACES) {
      expect(cardAllowed(place, state, 'unknown', NOW + JOINED_MS - 1)).toBe(false);
      expect(cardAllowed(place, state, 'not_member', NOW + JOINED_MS)).toBe(true);
    }
  });

  it('counts a win as the first only right after the first-win achievement unlocked', () => {
    expect(isFirstWin(NOW - 1000, NOW)).toBe(true);
    expect(isFirstWin(NOW - FIRST_WIN_FRESH_MS, NOW)).toBe(false);
    expect(isFirstWin(null, NOW)).toBe(false);
    expect(isFirstWin(undefined, NOW)).toBe(false);
  });

  it('counts shown once per place a day', () => {
    let state: CardState = {};
    const first = markShown(state, 'quest', NOW);
    expect(first.count).toBe(true);
    state = first.state;
    expect(markShown(state, 'quest', NOW + 3600_000).count).toBe(false);
    expect(markShown(state, 'you', NOW + 3600_000).count).toBe(true);
    expect(markShown(state, 'quest', NOW + DAY).count).toBe(true);
  });

  it('saves to one key and reads broken data as a fresh device', () => {
    const store = memoryStore();
    expect(readCardState(store)).toEqual({ shownOn: {} });
    const state = markShown(markDismissed({}, NOW), 'you', NOW).state;
    writeCardState(store, state);
    expect(readCardState(store)).toEqual(state);
    store.set(CARD_KEY, '{nope');
    expect(readCardState(store)).toEqual({});
    store.set(CARD_KEY, JSON.stringify({ dismissedAt: 'soon', joinedAt: NOW, shownOn: { quest: 5 } }));
    expect(readCardState(store)).toEqual({ joinedAt: NOW, shownOn: {} });
  });
});
