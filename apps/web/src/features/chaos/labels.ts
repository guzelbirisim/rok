import { type I18n, i18n, type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ChaosArmy, ChaosMutators, ChaosPieceKind, ChaosVariant, GameMeta } from '@rok/shared';

// Loaded with the app shell (mode metadata): short words only, no runtime imports. The longer
// explanations live in copy.ts, which only lazy screens load.

export const VARIANT_NAMES: Readonly<Record<ChaosVariant, MessageDescriptor>> = {
  standard: msg`Standard`,
  koth: msg`King of the Hill`,
  threeCheck: msg`Three-check`,
  atomic: msg`Atomic`,
  antichess: msg`Antichess`,
  crazyhouse: msg`Crazyhouse`,
  horde: msg`Horde`,
  chess960: msg`Chess960`,
};

export const SWITCH_NAMES: Readonly<Record<'guests' | 'fog' | 'draft', MessageDescriptor>> = {
  guests: msg`Guests`,
  fog: msg`Fog`,
  draft: msg`Draft`,
};

export const PIECE_NAMES: Readonly<Record<ChaosPieceKind, MessageDescriptor>> = {
  p: msg`Pawn`,
  n: msg`Knight`,
  b: msg`Bishop`,
  r: msg`Rook`,
  q: msg`Queen`,
  k: msg`King`,
  a: msg`Amazon`,
  c: msg`Cannon`,
  w: msg`Pac-Man`,
  m: msg`Draughts man`,
  d: msg`Draughts king`,
};

/** Army names; `grey` are the stones of a knocked-out army. */
export const ARMY_NAMES: Readonly<Record<ChaosArmy | 'grey', MessageDescriptor>> = {
  white: msg`White`,
  black: msg`Black`,
  red: msg`Red`,
  blue: msg`Blue`,
  yellow: msg`Yellow`,
  green: msg`Green`,
  grey: msg`Grey stone`,
};

/**
 * Result reasons of Chaos games, as the words after "White wins". The same words as @rok/shared's
 * CHAOS_REASONS, kept here because the shell must not pull in zod.
 */
export const CHAOS_RESULT_REASONS: Readonly<Record<string, MessageDescriptor>> = {
  'king-captured': msg`by taking the king`,
  explosion: msg`by blowing up the king`,
  'king-of-the-hill': msg`by reaching the hill`,
  'three-checks': msg`with three checks`,
  'lost-every-piece': msg`by losing every piece`,
  'horde-captured': msg`by taking every pawn`,
  'last-standing': msg`as the last king standing`,
};

/** What the setup pickers start from. */
export const DUEL_DEFAULT_MUTATORS: ChaosMutators = { variant: 'atomic', guests: true, fog: false, draft: false };
export const FFA_DEFAULT_MUTATORS = { variant: 'standard', guests: true, fog: false, draft: false } as const satisfies ChaosMutators;

/** "Atomic + Fog", "Standard", in the page language (or `lang`'s). Call it while rendering. */
export function mutatorsLabel(mutators: ChaosMutators | 'roll', lang: I18n = i18n): string {
  if (mutators === 'roll') return lang._(msg`Surprise`);
  const parts = [
    ...(mutators.variant === 'standard' ? [] : [VARIANT_NAMES[mutators.variant]]),
    ...(['guests', 'fog', 'draft'] as const).filter((key) => mutators[key]).map((key) => SWITCH_NAMES[key]),
  ];
  return parts.length > 0 ? parts.map((part) => lang._(part)).join(' + ') : lang._(VARIANT_NAMES.standard);
}

const isVariant = (variant: string): variant is ChaosVariant => variant in VARIANT_NAMES;

/** A stored Chaos game's chip, "Chaos · Atomic + Fog", in `lang`: the server keeps only the English label. */
export function storedChaosLabel(lang: I18n, chaos: NonNullable<GameMeta['chaos']>): string {
  const { variant, guests, fog, draft } = chaos;
  if (!isVariant(variant)) return chaos.label;
  const rules = mutatorsLabel({ variant, guests, fog, draft }, lang);
  return lang._(msg`Chaos · ${rules}`);
}
