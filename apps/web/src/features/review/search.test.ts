import { describe, expect, it } from 'vitest';
import { parseReviewSearch } from './search';

describe('parseReviewSearch', () => {
  it('reads every field', () => {
    expect(parseReviewSearch({ view: 'explore', ply: 12, line: 'e2e4,e7e5', move: '7' })).toEqual({
      view: 'explore',
      ply: 12,
      line: ['e2e4', 'e7e5'],
      move: 7,
    });
  });

  it('accepts the line as an array, the way the router may pass it', () => {
    expect(parseReviewSearch({ line: ['a7a8q'] })).toEqual({ line: ['a7a8q'] });
  });

  it('drops anything broken, so a bad link opens the report', () => {
    expect(parseReviewSearch({ view: 'nope', ply: -1, move: 1.5, line: 'e2e4,zz' })).toEqual({});
    expect(parseReviewSearch({ ply: '3; drop table' })).toEqual({});
    expect(parseReviewSearch({ ply: 99999 })).toEqual({});
  });

  it('keeps a long line to its first moves', () => {
    expect(parseReviewSearch({ line: Array(40).fill('e2e4') }).line).toHaveLength(24);
  });
});
