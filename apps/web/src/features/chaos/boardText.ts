import { msg } from '@lingui/core/macro';

// The Chaos board's words (boards/ChaosBoard.tsx), kept with the rest of the Chaos text so they share its catalog.

export const fogSquare = (square: string) => msg`${square}, hidden by fog`;
export const pieceOnSquare = (owner: string, piece: string, square: string) => msg`${owner} ${piece} on ${square}`;
export const goToSquare = (square: string) => msg`Go to ${square}`;
export const stopOnSquare = (square: string) => msg`Stop on ${square}`;
export const PICK_A_PIECE = msg`Pick a piece`;
export const PICK_A_PIECE_TITLE = msg`Pick a piece!`;
export const CANCEL = msg`Cancel`;
