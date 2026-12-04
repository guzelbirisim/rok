import { describe, expect, it } from 'vitest';
import { teamTitle } from './teamTitle';

describe('teamTitle', () => {
  it('lists brain then hand', () => {
    expect(teamTitle({ name: 'mira', you: false }, { name: 'lou', you: false })).toBe('mira + lou');
  });

  it('puts the viewer first as "you", whichever job they have', () => {
    expect(teamTitle({ name: 'kai', you: false }, { name: 'Ada', you: true })).toBe('you + kai');
  });

  it('leaves out empty seats', () => {
    expect(teamTitle(null, { name: 'lou', you: false })).toBe('lou');
    expect(teamTitle(null, null)).toBe('Open seats');
  });
});
