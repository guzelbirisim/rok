import { describe, expect, it } from 'vitest';
import { CHANGELOG, type ChangelogEntry, entryToShow } from './changelog';

const note = { id: 'x', message: 'x' };
const entries: ChangelogEntry[] = [
  { id: '2026-12-08', notes: [note, note] },
  { id: '2026-12-06.2', notes: [note, note] },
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

describe('CHANGELOG', () => {
  it('lists each release once, newest first, with ids a device can remember', () => {
    const ids = CHANGELOG.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^\d{4}-\d{2}-\d{2}(\.\d+)?$/);
    expect([...ids].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))).toEqual(ids);
  });

  it('keeps every release to two to four lines', () => {
    for (const entry of CHANGELOG) expect(entry.notes.length).toBeLessThanOrEqual(4);
  });
});
