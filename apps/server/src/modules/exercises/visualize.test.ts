import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { i18nFor } from '../../i18n';
import { visualizeItem } from './visualize';

const en = i18nFor('en');

const OPERA = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7'.split(' ');
const RUY = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'.split(' ');

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

describe('visualizeItem', () => {
  it('asks about the canvas example: the bishop on b5 and the pawn on a6', () => {
    const item = visualizeItem('x', RUY, 6, seeded(1), en);
    expect(item?.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    const [tap, choose] = item?.questions ?? [];
    expect(tap).toEqual({ kind: 'tap', text: "Where is White's light-squared bishop?", answer: 'b5' });
    expect(choose?.kind).toBe('choose');
    if (choose?.kind !== 'choose') return;
    expect(choose.text).toBe('Which black piece attacks it?');
    expect(choose.options.find((o) => o.correct)?.text).toBe('Pawn on a6');
    expect(choose.options).toHaveLength(4);
    expect(choose.options.at(-1)?.text).toBe('Nothing');
  });

  it.each([1, 2, 3, 4, 5])('builds a consistent item at level %i (2n half-moves)', (level) => {
    for (const [i, moves] of [OPERA, RUY].entries()) {
      const item = visualizeItem('x', moves, level * 2, seeded(level + i), en);
      if (!item) continue;
      expect(item.moves).toHaveLength(level * 2);
      const board = new Chess();
      for (const san of item.moves) board.move(san);
      expect(item.fen).toBe(board.fen());
      const [tap, choose] = item.questions;
      if (tap.kind !== 'tap' || choose.kind !== 'choose') throw new Error('question kinds');
      const piece = board.get(tap.answer as never);
      expect(piece?.color).toBe(board.turn());
      const attackers = board.attackers(tap.answer as never, board.turn() === 'w' ? 'b' : 'w');
      const correct = choose.options.filter((o) => o.correct);
      expect(correct).toHaveLength(1);
      if (attackers.length === 0) expect(correct[0]?.text).toBe('Nothing');
      else expect(attackers.map((sq) => sq as string)).toContain(correct[0]?.text.split(' on ')[1]);
    }
  });

  it('returns null when the sequence is too short', () => {
    expect(visualizeItem('x', ['e4'], 2, seeded(1), en)).toBeNull();
  });
});
