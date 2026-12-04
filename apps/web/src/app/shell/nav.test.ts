import { describe, expect, it } from 'vitest';
import { isNavActive, NAV_ITEMS } from './nav';

const active = (pathname: string) => NAV_ITEMS.filter((item) => isNavActive(item, pathname)).map((item) => item.label);

describe('isNavActive', () => {
  it('lights exactly one item for each section', () => {
    expect(active('/daily')).toEqual(['Quest']);
    expect(active('/chaos')).toEqual(['Chaos']);
    expect(active('/play')).toEqual(['Play']);
    expect(active('/computer')).toEqual(['Play']);
    expect(active('/tournaments/abc')).toEqual(['Play']);
    expect(active('/s/abc')).toEqual(['Play']);
    expect(active('/profile')).toEqual(['You']);
    expect(active('/learn')).toEqual(['Learn']);
    expect(active('/learn/school/forks/knight-fork')).toEqual(['Learn']);
    expect(active('/learn/advanced')).toEqual(['Learn']);
    expect(active('/leaderboard')).toEqual(['You']);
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
});
