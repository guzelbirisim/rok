import { BOARD_CROSS, frameOf, parseSquare } from '@rok/rules/chaos';
import { FOUR_ARMIES } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { displayCell } from '@/boards/fourPlayerGeometry';
import { displayCell as chaosCell } from '../../chaos/boardGeometry';
import { toScreen } from '../../reactions/placement';
import { crossView } from './crossView';

describe('cross-board perspective', () => {
  it('turns through 180 degrees even when the opposite army is missing', () => {
    const view = crossView('green', true, (army) => army !== 'blue');
    expect(view.bottom).toBe('blue');
    expect(view.order).toEqual(['yellow', 'green', 'red']);
  });

  it('keeps a reaction on h1 in both cross-board modes from every seat', () => {
    const h1 = parseSquare(BOARD_CROSS, 'h1')!;
    for (const home of FOUR_ARMIES) {
      for (const flipped of [false, true]) {
        const { bottom, boardTurns } = crossView(home, flipped, () => true);
        const [x, y] = toScreen([7.5 / 14, 13.5 / 14], boardTurns);
        const cell = { row: Math.floor(y * 14), col: Math.floor(x * 14) };
        expect(cell).toEqual(displayCell('h1', bottom));
        expect(cell).toEqual(chaosCell(BOARD_CROSS, h1, frameOf(bottom).forward));
      }
    }
  });
});
