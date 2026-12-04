import type { LinePreview } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { applyChoices, linePgn } from './lineChoice';

const preview: LinePreview = {
  color: 'white',
  name: 'Italian Game: Two Knights Defense',
  moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5'],
  sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'],
  source: 'game:abc',
  warnings: [
    { ply: 4, played: { uci: 'f1c4', san: 'Bc4' }, best: { uci: 'f1b5', san: 'Bb5' }, drop: 9 },
    { ply: 6, played: { uci: 'f3g5', san: 'Ng5' }, best: { uci: 'd2d3', san: 'd3' }, drop: 12 },
  ],
};

describe('applyChoices', () => {
  it('keeps the game moves by default', () => {
    expect(applyChoices(preview, {})).toEqual({ moves: preview.moves, sans: preview.sans, positions: 4, cut: null, source: 'game:abc' });
  });

  it("ends the line at the first move swapped for Stockfish's", () => {
    const last = applyChoices(preview, { 6: true });
    expect(last.sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3']);
    const early = applyChoices(preview, { 6: true, 4: true });
    expect(early).toMatchObject({ moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'], positions: 3, cut: 4 });
  });

  it('counts Black positions on odd plies', () => {
    expect(
      applyChoices({ ...preview, color: 'black', moves: preview.moves.slice(0, 6), sans: preview.sans.slice(0, 6), warnings: [] }, {})
        .positions,
    ).toBe(3);
  });
});

it('writes move numbers', () => {
  expect(linePgn(['e4', 'e5', 'Nf3'])).toBe('1.e4 e5 2.Nf3');
});
