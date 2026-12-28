import { describe, expect, it } from 'vitest';
import { TILE_LEGEND, tileLook } from './move-tiles';

describe('tileLook', () => {
  it('marks the three kinds of errors so color is never the only signal', () => {
    expect(tileLook('inaccuracy')).toMatchObject({ kind: 'inaccuracy', mark: '·' });
    expect(tileLook('mistake')).toMatchObject({ kind: 'mistake', mark: '?' });
    expect(tileLook('blunder')).toMatchObject({ kind: 'blunder', mark: '??' });
  });

  it('shows every other move as a plain good tile', () => {
    for (const q of ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book'] as const) {
      expect(tileLook(q)).toMatchObject({ kind: 'good', mark: '' });
    }
  });

  it('counts a miss as a mistake', () => {
    expect(tileLook('miss').kind).toBe('mistake');
  });

  it('shows unanalyzed moves as pending', () => {
    expect(tileLook(null).kind).toBe('pending');
  });

  it('lists the legend from good to blunder with distinct marks', () => {
    expect(TILE_LEGEND.map((l) => l.kind)).toEqual(['good', 'inaccuracy', 'mistake', 'blunder']);
    expect(new Set(TILE_LEGEND.map((l) => l.mark)).size).toBe(4);
  });
});
