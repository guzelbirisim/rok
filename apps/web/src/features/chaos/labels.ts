import type { ChaosMutators, ChaosVariant } from '@rok/shared';

// Loaded with the app shell (mode metadata): short words only, no runtime imports. The longer
// explanations live in copy.ts, which only lazy screens load.

const VARIANT_NAMES: Readonly<Record<ChaosVariant, string>> = {
  standard: 'Standard',
  koth: 'King of the Hill',
  threeCheck: 'Three-check',
  atomic: 'Atomic',
  antichess: 'Antichess',
  crazyhouse: 'Crazyhouse',
  horde: 'Horde',
  chess960: 'Chess960',
};

/**
 * Result reasons of Chaos games, as the words after "White wins". The same words as @rok/shared's
 * CHAOS_REASONS, kept here because the shell must not pull in zod.
 */
export const CHAOS_RESULT_REASONS: Readonly<Record<string, string>> = {
  'king-captured': 'by taking the king',
  explosion: 'by blowing up the king',
  'king-of-the-hill': 'by reaching the hill',
  'three-checks': 'with three checks',
  'lost-every-piece': 'by losing every piece',
  'horde-captured': 'by taking every pawn',
  'last-standing': 'as the last king standing',
};

/** What the setup pickers start from. */
export const DUEL_DEFAULT_MUTATORS: ChaosMutators = { variant: 'atomic', guests: true, fog: false, draft: false };
export const FFA_DEFAULT_MUTATORS = { variant: 'standard', guests: true, fog: false, draft: false } as const satisfies ChaosMutators;

/** "Atomic + Fog", "Standard": the same words as the server's label. */
export function mutatorsLabel(mutators: ChaosMutators | 'roll'): string {
  if (mutators === 'roll') return 'Roll the dice';
  const parts = [
    ...(mutators.variant === 'standard' ? [] : [VARIANT_NAMES[mutators.variant]]),
    ...(mutators.guests ? ['Guests'] : []),
    ...(mutators.fog ? ['Fog'] : []),
    ...(mutators.draft ? ['Draft'] : []),
  ];
  return parts.length > 0 ? parts.join(' + ') : 'Standard';
}
