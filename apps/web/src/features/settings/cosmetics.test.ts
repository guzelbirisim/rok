import { describe, expect, it } from 'vitest';
import { pickerItems, syncedLook } from './cosmetics';

describe('pickerItems', () => {
  it('locks achievement items with their unlock, and opens only free ones when signed out', () => {
    const signedOut = pickerItems('pieces', null);
    expect(signedOut.find((i) => i.id === 'gold')).toEqual({ id: 'gold', locked: true, unlockBy: 'wins-10' });
    expect(signedOut.find((i) => i.id === 'classic')?.locked).toBe(false);
    const owner = pickerItems('pieces', ['chessnut', 'classic', 'gold']);
    expect(owner.filter((i) => !i.locked).map((i) => i.id)).toEqual(['chessnut', 'classic', 'gold']);
    expect(pickerItems('board', null).every((i) => ['grape', 'neon', 'mint'].includes(i.id) !== i.locked)).toBe(true);
  });
});

describe('syncedLook', () => {
  const owned = ['chessnut', 'classic', 'grape', 'neon', 'mint', 'gold'] as const;

  it("follows the account's pick on every device", () => {
    const mine = { owned: [...owned], equipped: { pieces: 'gold', board: 'neon' } as const };
    expect(syncedLook({ pieces: 'classic', board: 'mint' }, mine)).toEqual({ pieces: 'gold', board: 'neon' });
  });

  it("keeps the device's own owned pick before the first pick on the account", () => {
    expect(syncedLook({ pieces: 'classic', board: 'mint' }, { owned: [...owned], equipped: null })).toEqual({
      pieces: 'classic',
      board: 'mint',
    });
    expect(syncedLook({ pieces: 'glow', board: 'sunset' }, { owned: [...owned], equipped: null })).toEqual({
      pieces: 'chessnut',
      board: 'grape',
    });
  });

  it('drops unlocked items after signing out', () => {
    expect(syncedLook({ pieces: 'gold', board: 'mint' }, null)).toEqual({ pieces: 'chessnut', board: 'mint' });
  });
});
