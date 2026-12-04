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
  standard: { name: 'Standard', text: 'Normal chess rules. The chaos comes from the other switches.', illustration: 'chessPawn' },
  koth: {
    name: 'King of the Hill',
    text: 'Walk your king onto one of the four middle squares (d4, e4, d5, e5) and you win on the spot. Checkmate still wins too.',
    illustration: 'crown',
  },
  threeCheck: { name: 'Three-check', text: 'Put the enemy king in check three times and you win.', illustration: 'fire' },
  atomic: {
    name: 'Atomic',
    text: "Every capture explodes. The capturing piece and every piece next to the square vanish, except pawns. Kings can't capture. Blow up the enemy king to win.",
    illustration: 'dizzyFace',
  },
  antichess: {
    name: 'Antichess',
    text: 'Lose to win! If you can capture, you must. There is no check and the king is a normal piece. Lose all your pieces, or get stuck, and you win.',
    illustration: 'ghost',
  },
  crazyhouse: {
    name: 'Crazyhouse',
    text: 'Pieces you capture join your side. On your turn you can drop one from your pocket onto an empty square instead of moving.',
    illustration: 'sparkles',
  },
  horde: {
    name: 'Horde',
    text: 'White is a horde of 36 pawns and wins by checkmate. Black wins by taking every last pawn.',
    illustration: 'people',
  },
  chess960: {
    name: 'Chess960',
    text: 'The back row is shuffled, the same way for both sides. You can still castle: the king and rook land where they would in normal chess.',
    illustration: 'fourLeafClover',
  },
};

export const SWITCH_COPY: Readonly<Record<'guests' | 'fog' | 'draft', MutatorCopy>> = {
  guests: {
    name: 'Guests',
    text: 'Pieces from other games join both armies, in the same spots on each side: Amazon, Cannon, Pac-Man and Draughts men.',
    illustration: 'partyPopper',
  },
  fog: {
    name: 'Fog',
    text: 'You only see your own pieces and the squares they can reach. There is no check, so a king can walk into danger: take the enemy king to win.',
    illustration: 'ghost',
  },
  draft: {
    name: 'Draft',
    text: 'Before move 1 everyone gets 60 seconds and 39 points to buy an army and set it up on their first two rows. Your king is free. Nobody sees the other army until the game starts.',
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
