import { describe, expect, it } from 'vitest';
import { COSMETICS, type Cosmetic, ownedCosmetics, ownsCosmetic, rewardsOf, STICKER_PACK_IDS } from './cosmetics';
import { STICKERS } from './reactions';

describe('cosmetics ownership', () => {
  it('owns only the free items without achievements', () => {
    expect(ownedCosmetics([])).toEqual(COSMETICS.filter((c) => c.source.type === 'free').map((c) => c.id));
  });

  it('adds the rewards of unlocked achievements', () => {
    const owned = ownedCosmetics(['wins-10', 'first-game']);
    expect(owned).toContain('gold');
    expect(owned).not.toContain('glow');
    expect(rewardsOf('wins-10').map((c) => c.id)).toEqual(['gold']);
  });

  it('never owns a paid item yet', () => {
    const paid: Cosmetic = { id: 'future', kind: 'board', source: { type: 'paid', sku: 'board-future' } };
    expect(ownsCosmetic(paid, new Set(['wins-10', 'tournament-win']))).toBe(false);
  });

  it('gives everyone the Rok crew and Rok stickers and unlocks the other packs with achievements', () => {
    expect(ownedCosmetics([])).toEqual(expect.arrayContaining(['rokCrew', 'rokStickers']));
    expect(ownedCosmetics([])).not.toContain('chessStickers');
    expect(ownedCosmetics(['first-win'])).toContain('chessStickers');
    expect(ownedCosmetics(['chaos-survivor'])).toContain('partyStickers');
    expect(rewardsOf('first-win').map((c) => c.id)).toEqual(['toy', 'chessStickers']);
  });

  it('puts every sticker in a registered pack', () => {
    const packs = new Set<string>(STICKER_PACK_IDS);
    for (const pack of Object.values(STICKERS)) expect(packs).toContain(pack);
  });

  it('keeps every item id unique', () => {
    expect(new Set(COSMETICS.map((c) => c.id)).size).toBe(COSMETICS.length);
  });
});
