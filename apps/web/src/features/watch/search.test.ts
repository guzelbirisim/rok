import { describe, expect, it } from 'vitest';
import { parseWatchSearch, watchSearch } from './search';

describe('watch search', () => {
  it('keeps the focus, tournament and website room from the URL, and drops junk', () => {
    expect(parseWatchSearch({ focus: 'abc', tournament: 't1', room: 'watchall1', other: 'x' })).toEqual({
      focus: 'abc',
      tournament: 't1',
      room: 'watchall1',
    });
    expect(parseWatchSearch({ focus: '', room: 42, tournament: 'x'.repeat(33) })).toEqual({});
  });

  it('puts a website room in /watch links so a reload or a shared link finds it', () => {
    expect(watchSearch({ kind: 'web', code: 'ab12cd' })).toEqual({ room: 'ab12cd' });
    expect(watchSearch({ kind: 'web', code: 'ab12cd' }, { focus: 'g1' })).toEqual({ focus: 'g1', room: 'ab12cd' });
  });

  it('leaves Discord rooms and no room out of the URL', () => {
    expect(watchSearch({ kind: 'discord', instanceId: 'i-1' }, { tournament: 't1' })).toEqual({ tournament: 't1' });
    expect(watchSearch(null)).toEqual({});
  });
});
