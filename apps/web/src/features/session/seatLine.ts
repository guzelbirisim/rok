import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';

export interface SeatLineInput {
  color?: 'white' | 'black';
  /** It's this seat's turn. */
  active: boolean;
  /** The viewer sits here. */
  you: boolean;
  connected: boolean;
  /** The seat's own name ("Board 1 White"), already in the page language; used when nothing else applies. */
  label: string;
}

/** A seat card's second line: "White · your move", "Black · to move", "Black · away", or the seat label. */
export function seatLine({ color, active, you, connected, label }: SeatLineInput, i18n: I18n): string {
  const state = !connected ? 'away' : active ? (you ? 'yours' : 'theirs') : null;
  if (!color) {
    if (state === 'away') return i18n._(msg`Away`);
    if (state === 'yours') return i18n._(msg`Your move`);
    if (state === 'theirs') return i18n._(msg`To move`);
    return label;
  }
  const side = i18n._(color === 'white' ? msg`White` : msg`Black`);
  if (state === 'away') return i18n._(msg`${side} · away`);
  if (state === 'yours') return i18n._(msg`${side} · your move`);
  if (state === 'theirs') return i18n._(msg`${side} · to move`);
  return side;
}
