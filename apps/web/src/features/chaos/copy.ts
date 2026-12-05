import type { ChaosMutators, ChaosVariant, ChaosPieceKind as PieceKind } from '@rok/shared';
import type { IllustrationName } from '@/assets/illustrations';
import type { TermId } from '@/ui/kit/glossary';
import type { HowToStep } from '../modes/types';

// Explanations for lazy screens (lobby, games). Names and labels for the shell live in labels.ts.

export interface MutatorCopy {
  name: string;
  /** One or two sentences a beginner understands. */
  text: string;
  illustration: IllustrationName;
}

export const VARIANT_COPY: Readonly<Record<ChaosVariant, MutatorCopy>> = {
  standard: { name: 'Standard', text: 'Normal chess rules.', illustration: 'chessPawn' },
  koth: {
    name: 'King of the Hill',
    text: 'Get your king to one of the four middle squares to win. Checkmate wins too.',
    illustration: 'crown',
  },
  threeCheck: { name: 'Three-check', text: 'Check the enemy king three times to win.', illustration: 'fire' },
  atomic: {
    name: 'Atomic',
    text: "Captures explode and take out every piece next to them, except pawns. Kings can't capture. Blow up the enemy king to win.",
    illustration: 'dizzyFace',
  },
  antichess: {
    name: 'Antichess',
    text: 'Lose all your pieces to win. If you can capture, you must. No check: the king is a normal piece.',
    illustration: 'ghost',
  },
  crazyhouse: {
    name: 'Crazyhouse',
    text: 'Pieces you capture join your army. On your turn, drop one onto an empty square instead of moving.',
    illustration: 'sparkles',
  },
  horde: {
    name: 'Horde',
    text: 'White is 36 pawns and wins by checkmate. Black wins by taking every pawn.',
    illustration: 'people',
  },
  chess960: {
    name: 'Chess960',
    text: 'The back row is shuffled, the same for both sides. Castling still works.',
    illustration: 'fourLeafClover',
  },
};

export const SWITCH_COPY: Readonly<Record<'guests' | 'fog' | 'draft', MutatorCopy>> = {
  guests: {
    name: 'Guests',
    text: 'Pieces from other games join both armies: Amazon, Cannon, Pac-Man and Draughts men.',
    illustration: 'partyPopper',
  },
  fog: {
    name: 'Fog',
    text: 'You only see what your pieces can reach. No check: take the enemy king to win.',
    illustration: 'ghost',
  },
  draft: {
    name: 'Draft',
    text: 'Spend 39 points in 60 seconds on an army and set it up. Your king is free. The other army stays secret.',
    illustration: 'key',
  },
};

export type GuestKind = Extract<PieceKind, 'a' | 'c' | 'w' | 'm' | 'd'>;

export interface GuestCopy {
  name: string;
  text: string;
  /** Draft price. */
  points: number;
  term: TermId;
}

export const GUEST_COPY: Readonly<Record<GuestKind, GuestCopy>> = {
  a: { name: 'Amazon', text: 'Moves like a queen or like a knight. The strongest piece around.', points: 12, term: 'amazon' },
  c: {
    name: 'Cannon',
    text: 'Moves like a rook. To capture it must jump over exactly one piece, of any color, onto the target.',
    points: 5,
    term: 'cannon',
  },
  w: {
    name: 'Pac-Man',
    text: 'Moves like a rook, but sliding off the left edge brings it back on the right, and the other way round.',
    points: 5,
    term: 'pac-man',
  },
  m: {
    name: 'Draughts man',
    text: 'Steps one square diagonally forward. It captures by jumping over a neighbor onto the empty square behind, and may keep jumping. It becomes a Draughts king on the last row.',
    points: 2,
    term: 'draughts-man',
  },
  d: {
    name: 'Draughts king',
    text: 'Steps and jumps one square in any diagonal direction, forward or back.',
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
