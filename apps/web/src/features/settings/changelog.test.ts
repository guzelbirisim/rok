import type { ChangelogEntry } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { entryToShow } from './changelog';

const entries: ChangelogEntry[] = [
  { id: '2026-12-08', notes: ['x', 'x'] },
  { id: '2026-12-06.2', notes: ['x', 'x'] },
];

describe('entryToShow', () => {
  it('shows the newest release once to a device that saw an older one', () => {
    expect(entryToShow(entries, '2026-12-06.2', true)?.id).toBe('2026-12-08');
    expect(entryToShow(entries, '2026-12-08', true)).toBeNull();
  });

  it('greets a returning player who never saw a note, but not a first visit', () => {
    expect(entryToShow(entries, null, true)?.id).toBe('2026-12-08');
    expect(entryToShow(entries, null, false)).toBeNull();
  });

  it('shows the newest when the remembered one is gone from the list', () => {
    expect(entryToShow(entries, '2025-01-01', true)?.id).toBe('2026-12-08');
  });
});
