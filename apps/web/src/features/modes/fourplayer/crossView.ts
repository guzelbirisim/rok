import { FOUR_ARMIES, type FourArmy } from '@rok/shared';
import { sidesFor } from '@/boards/fourPlayerGeometry';
import type { BoardTurns } from '../../reactions/placement';

/** Rotate the whole cross before skipping any empty seat: it can be the one opposite you. */
export function crossView(home: FourArmy, flipped: boolean, seated: (army: FourArmy) => boolean) {
  const boardTurns = ((FOUR_ARMIES.indexOf(home) + (flipped ? 2 : 0)) % 4) as BoardTurns;
  const bottom = FOUR_ARMIES[boardTurns];
  const { left, top, right } = sidesFor(bottom);
  return { bottom, boardTurns, order: [bottom, left, top, right].filter(seated) };
}
