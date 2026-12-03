import { describe, expect, it } from 'vitest';
import { type PendingEntry, settlePending, visiblePending } from './pendingWrite';

const entry = (id: number, basis: number, value: string): PendingEntry<string> => ({ id, basis, value });

describe('pending writes', () => {
  it('show only while the server is still at the state they were made against', () => {
    expect(visiblePending(entry(1, 4, 'e4'), 4)).toBe('e4');
    expect(visiblePending(entry(1, 4, 'e4'), 5)).toBeNull();
    expect(visiblePending(null, 4)).toBeNull();
  });

  it("are retired by their own answer only, so a late answer can't clear a newer write", () => {
    const newer = entry(2, 4, 'Nf3');
    expect(settlePending(newer, 1)).toBe(newer);
    expect(settlePending(newer, 2)).toBeNull();
  });
});
