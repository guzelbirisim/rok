import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ChaosMutators, ChaosVariant, ChaosPieceKind as PieceKind } from '@rok/shared';
import type { IllustrationName } from '@/assets/illustrations';
import type { TermId } from '@/ui/kit/glossary';
import type { HowToStep } from '../modes/types';
import { PIECE_NAMES, SWITCH_NAMES, VARIANT_NAMES } from './labels';

// Explanations for lazy screens (lobby, games). Names and labels for the shell live in labels.ts.

export interface MutatorCopy {
  name: MessageDescriptor;
  /** One or two sentences a beginner understands. */
  text: MessageDescriptor;
  illustration: IllustrationName;
}

export const VARIANT_COPY: Readonly<Record<ChaosVariant, MutatorCopy>> = {
  standard: { name: VARIANT_NAMES.standard, text: msg`Normal chess rules.`, illustration: 'chessPawn' },
  koth: {
    name: VARIANT_NAMES.koth,
    text: msg`Get your king to one of the four middle squares to win. Checkmate wins too.`,
    illustration: 'crown',
  },
  threeCheck: { name: VARIANT_NAMES.threeCheck, text: msg`Check the enemy king three times to win.`, illustration: 'fire' },
  atomic: {
    name: VARIANT_NAMES.atomic,
    text: msg`Captures explode and take out every piece next to them, except pawns. Kings can't capture. Blow up the enemy king to win.`,
    illustration: 'dizzyFace',
  },
  antichess: {
    name: VARIANT_NAMES.antichess,
    text: msg`Lose all your pieces to win. If you can capture, you must. No check: the king is a normal piece.`,
    illustration: 'ghost',
  },
  crazyhouse: {
    name: VARIANT_NAMES.crazyhouse,
    text: msg`Pieces you capture join your army. On your turn, drop one onto an empty square instead of moving.`,
    illustration: 'sparkles',
  },
  horde: {
    name: VARIANT_NAMES.horde,
    text: msg`White is 36 pawns and wins by checkmate. Black wins by taking every pawn.`,
    illustration: 'people',
  },
  chess960: {
    name: VARIANT_NAMES.chess960,
    text: msg`The back row is shuffled, the same for both sides. Castling still works.`,
    illustration: 'fourLeafClover',
  },
};

export const SWITCH_COPY: Readonly<Record<'guests' | 'fog' | 'draft', MutatorCopy>> = {
  guests: {
    name: SWITCH_NAMES.guests,
    text: msg`Pieces from other games join both armies: Amazon, Cannon, Pac-Man and Draughts men.`,
    illustration: 'partyPopper',
  },
  fog: {
    name: SWITCH_NAMES.fog,
    text: msg`You only see what your pieces can reach. No check: take the enemy king to win.`,
    illustration: 'ghost',
  },
  draft: {
    name: SWITCH_NAMES.draft,
    text: msg`Spend 39 points in 60 seconds on an army and set it up. Your king is free. The other army stays secret.`,
    illustration: 'key',
  },
};

export type GuestKind = Extract<PieceKind, 'a' | 'c' | 'w' | 'm' | 'd'>;

export interface GuestCopy {
  name: MessageDescriptor;
  text: MessageDescriptor;
  /** Draft price. */
  points: number;
  term: TermId;
}

export const GUEST_COPY: Readonly<Record<GuestKind, GuestCopy>> = {
  a: { name: PIECE_NAMES.a, text: msg`Moves like a queen or like a knight. The strongest piece around.`, points: 12, term: 'amazon' },
  c: {
    name: PIECE_NAMES.c,
    text: msg`Moves like a rook. To capture it must jump over exactly one piece, of any color, onto the target.`,
    points: 5,
    term: 'cannon',
  },
  w: {
    name: PIECE_NAMES.w,
    text: msg`Moves like a rook, but sliding off the left edge brings it back on the right, and the other way round.`,
    points: 5,
    term: 'pac-man',
  },
  m: {
    name: PIECE_NAMES.m,
    text: msg`Steps one square diagonally forward. It captures by jumping over a neighbor onto the empty square behind, and may keep jumping. It becomes a Draughts king on the last row.`,
    points: 2,
    term: 'draughts-man',
  },
  d: {
    name: PIECE_NAMES.d,
    text: msg`Steps and jumps one square in any diagonal direction, forward or back.`,
    points: 4,
    term: 'draughts-king',
  },
};

const GUEST_TERMS: TermId[] = Object.values(GUEST_COPY).map((g) => g.term);
/** How-to steps for the switches that are on: the rules of this one game. */
export function mutatorSteps(mutators: ChaosMutators): HowToStep[] {
  const variant = VARIANT_COPY[mutators.variant];
  const steps: HowToStep[] = [{ illustration: variant.illustration, title: variant.name, text: variant.text }];
  for (const key of ['guests', 'fog', 'draft'] as const) {
    if (!mutators[key]) continue;
    const copy = SWITCH_COPY[key];
    steps.push({ illustration: copy.illustration, title: copy.name, text: copy.text, terms: key === 'guests' ? GUEST_TERMS : undefined });
  }
  return steps;
}
