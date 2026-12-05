import { describe, expect, it } from 'vitest';
import { teamTitle } from './teamTitle';

const words = { you: 'you', empty: 'Open seats' };

describe('teamTitle', () => {
  it('lists brain then hand', () => {
    expect(teamTitle({ name: 'mira', you: false }, { name: 'lou', you: false }, words)).toBe('mira + lou');
  });

  it('puts the viewer first as "you", whichever job they have', () => {
    expect(teamTitle({ name: 'kai', you: false }, { name: 'Ada', you: true }, words)).toBe('you + kai');
    expect(teamTitle({ name: 'kai', you: false }, { name: 'Ada', you: true }, { you: 'sen', empty: 'Boş' })).toBe('sen + kai');
  });

  it('leaves out empty seats', () => {
    expect(teamTitle(null, { name: 'lou', you: false }, words)).toBe('lou');
    expect(teamTitle(null, null, words)).toBe('Open seats');
  });
});
