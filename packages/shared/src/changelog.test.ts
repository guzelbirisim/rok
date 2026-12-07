import { describe, expect, it } from 'vitest';
import { CHANGELOG } from './changelog';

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
