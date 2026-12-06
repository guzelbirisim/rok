import { describe, expect, it } from 'vitest';
import { i18nIn } from '@/lib/i18n/testing';
import { materialEdgeText } from './material';

describe('materialEdgeText', () => {
  it('describes the edge in pieces when it is simple', async () => {
    const en = await i18nIn('en');
    expect(materialEdgeText(en, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'white')).toBe('Up a rook');
    expect(materialEdgeText(en, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'black')).toBe('Down 5 points');
    expect(materialEdgeText(en, '6k1/8/8/8/8/8/1PP5/1N4K1 w - - 0 1', 'white')).toBe('Up a knight and 2 pawns');
    expect(materialEdgeText(en, '6k1/1p6/8/8/8/8/8/R5K1 w - - 0 1', 'white')).toBe('Up a rook for a pawn');
    expect(materialEdgeText(en, 'qr4k1/8/8/8/8/8/PPP5/RNBQK3 w - - 0 1', 'white')).toBe('Up 9 points');
    expect(materialEdgeText(en, '6k1/8/8/8/8/8/8/6K1 w - - 0 1', 'white')).toBe('Even material');
  });

  it('starts with a capital when the language puts the pieces first', async () => {
    const tr = await i18nIn('tr');
    expect(materialEdgeText(tr, '6k1/1p6/8/8/8/8/8/R5K1 w - - 0 1', 'white')).toMatch(/^Bir piyon/);
    expect(materialEdgeText(tr, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'white')).toMatch(/^Bir kale/);
  });
});
