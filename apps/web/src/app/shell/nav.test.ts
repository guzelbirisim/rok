import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import type { NavHome } from '@/stores/navHome';
import { isNavActive, NAV_ITEMS } from './nav';

const active = (pathname: string, home: NavHome | null = null) =>
  NAV_ITEMS.filter((item) => isNavActive(item, pathname, home)).map((item) => inEnglish(item.label));

describe('NAV_ITEMS', () => {
  it('keeps Quest next to You, after the play tabs', () => {
    expect(NAV_ITEMS.map((item) => inEnglish(item.label))).toEqual(['Play', 'Chaos', 'Learn', 'Quest', 'You']);
  });
});

describe('isNavActive', () => {
  it('lights exactly one item for each section', () => {
    expect(active('/daily')).toEqual(['Quest']);
    expect(active('/chaos')).toEqual(['Chaos']);
    expect(active('/play')).toEqual(['Play']);
    expect(active('/computer')).toEqual(['Play']);
    expect(active('/tournaments/abc')).toEqual(['Play']);
    expect(active('/profile')).toEqual(['You']);
    expect(active('/learn')).toEqual(['Learn']);
    expect(active('/learn/school/forks/knight-fork')).toEqual(['Learn']);
    expect(active('/learn/advanced')).toEqual(['Learn']);
    expect(active('/leaderboard')).toEqual(['Play']);
    expect(active('/friends')).toEqual(['Play']);
    expect(active('/games/abc/review')).toEqual(['You']);
    expect(active('/settings')).toEqual(['You']);
    expect(active('/u/42')).toEqual(['You']);
  });

  it('does not match a path that only starts with the same letters', () => {
    expect(active('/dailyx')).toEqual([]);
    expect(active('/playground')).toEqual([]);
    expect(active('/learning')).toEqual([]);
    expect(active('/')).toEqual([]);
  });

  it('lights the home tab of the live game on screen, whatever the path', () => {
    expect(active('/s/abc', 'chaos')).toEqual(['Chaos']);
    expect(active('/s/abc', 'play')).toEqual(['Play']);
    expect(active('/watch', 'chaos')).toEqual(['Chaos']);
    // Still loading: no game yet, so no tab is claimed.
    expect(active('/s/abc')).toEqual([]);
  });
});
