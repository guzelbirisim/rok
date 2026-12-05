import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { HandBrainPiece } from '@rok/shared';

/** A piece type as a label on its own: "Knight". */
export const PIECE_LABELS: Record<HandBrainPiece, MessageDescriptor> = {
  p: msg({ message: 'Pawn', context: 'piece label' }),
  n: msg({ message: 'Knight', context: 'piece label' }),
  b: msg({ message: 'Bishop', context: 'piece label' }),
  r: msg({ message: 'Rook', context: 'piece label' }),
  q: msg({ message: 'Queen', context: 'piece label' }),
  k: msg({ message: 'King', context: 'piece label' }),
};

/** A piece type inside a sentence: "Move a knight!". */
export const PIECE_NAMES: Record<HandBrainPiece, MessageDescriptor> = {
  p: msg({ message: 'pawn', context: 'piece in a sentence' }),
  n: msg({ message: 'knight', context: 'piece in a sentence' }),
  b: msg({ message: 'bishop', context: 'piece in a sentence' }),
  r: msg({ message: 'rook', context: 'piece in a sentence' }),
  q: msg({ message: 'queen', context: 'piece in a sentence' }),
  k: msg({ message: 'king', context: 'piece in a sentence' }),
};
