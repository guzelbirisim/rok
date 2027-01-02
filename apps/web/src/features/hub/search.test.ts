import { ratingPool } from '@rok/rules';
import { MATCH_COMPUTER_AFTER_MS, MATCH_TIMES, type SearchView } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { COMPUTER_AFTER_MS, offerEnding, SEARCH_TIMES, searchRange, waitText } from './search';

const search = (offerId: string | null): SearchView => ({
  times: ['5+0'],
  since: 0,
  range: 100,
  offer: offerId ? ({ id: offerId } as SearchView['offer']) : null,
});

describe('search helpers', () => {
  it('mirror the shared clocks, which the shell may not import', () => {
    expect(SEARCH_TIMES.map((t) => [t.id, t.pool])).toEqual(Object.entries(MATCH_TIMES).map(([id, clock]) => [id, ratingPool(clock)]));
    expect(COMPUTER_AFTER_MS).toBe(MATCH_COMPUTER_AFTER_MS);
  });

  it('write waits and ranges', () => {
    expect([0, 7_400, 750_000].map(waitText)).toEqual(['0:00', '0:07', '12:30']);
    expect(searchRange({ range: 150 }, { rating: 800 })).toEqual({ low: 650, high: 950 });
    expect(searchRange({ range: 300 }, { rating: 250 })).toEqual({ low: 100, high: 550 });
    expect(searchRange({ range: null }, { rating: 800 })).toBeNull();
  });

  it('tell a missed offer from one the other player missed', () => {
    expect(offerEnding(search('a'), search(null), false)).toBe('again');
    expect(offerEnding(search('a'), search('b'), false)).toBe('again');
    expect(offerEnding(search('a'), null, false)).toBe('missed');
    expect(offerEnding(search('a'), null, true)).toBeNull();
    expect(offerEnding(search('a'), search('a'), false)).toBeNull();
    expect(offerEnding(search(null), null, false)).toBeNull();
  });
});
