import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ChaosConfig, ChaosMutators, ChaosQueueSetup } from '@rok/shared';
import { mutatorsLabel } from './labels';

/** The Chaos lobby's tiles. Duel tiles carry their rules; the others change what the big button does. */
export const CHAOS_PICKS = ['surprise', 'guests', 'fog', 'atomic', 'crazyhouse', 'draft', 'ffa', 'stays', 'custom'] as const;
export type ChaosPick = (typeof CHAOS_PICKS)[number];
export type DuelPreset = Exclude<ChaosPick, 'ffa' | 'stays' | 'custom'>;

const plain = { variant: 'standard', guests: false, fog: false, draft: false } as const satisfies ChaosMutators;

/** One rule each, so every tile is a game you can explain in a word. `roll`: the server rolls when the game starts. */
export const DUEL_PRESETS: Readonly<Record<DuelPreset, ChaosMutators | 'roll'>> = {
  surprise: 'roll',
  guests: { ...plain, guests: true },
  fog: { ...plain, fog: true },
  atomic: { ...plain, variant: 'atomic' },
  crazyhouse: { ...plain, variant: 'crazyhouse' },
  draft: { ...plain, draft: true },
};

export const PICK_LABELS: Readonly<Record<ChaosPick, MessageDescriptor>> = {
  surprise: msg`Surprise`,
  guests: msg`Guests`,
  fog: msg`Fog`,
  atomic: msg`Atomic`,
  crazyhouse: msg`Crazyhouse`,
  draft: msg`Draft`,
  ffa: msg`Free-for-all`,
  stays: msg`Winner stays`,
  custom: msg`Custom`,
};

export const isDuelPick = (pick: ChaosPick): pick is DuelPreset | 'custom' => pick !== 'ffa' && pick !== 'stays';

/**
 * The duel a tile sends. Presets play on the clock picked in Custom, with random colors; Custom sends
 * everything picked there.
 */
export function duelConfigFor(pick: DuelPreset | 'custom', custom: ChaosConfig): ChaosConfig {
  if (pick === 'custom') return custom;
  return { mutators: DUEL_PRESETS[pick], timeControl: custom.timeControl, color: 'random' };
}

/** Winner stays plays surprise duels on the Custom clock; "Use Custom" switches the line to the Custom rules. */
export function queueSetupFor(custom: ChaosConfig, useCustom = false): ChaosQueueSetup {
  return { mutators: useCustom ? custom.mutators : 'roll', timeControl: custom.timeControl };
}

/** What the big button says. */
export function heroLabel(pick: ChaosPick, inLine: boolean): MessageDescriptor {
  switch (pick) {
    case 'surprise':
      return msg`Play Chaos`;
    case 'guests':
      return msg`Play Guests`;
    case 'fog':
      return msg`Play Fog`;
    case 'atomic':
      return msg`Play Atomic`;
    case 'crazyhouse':
      return msg`Play Crazyhouse`;
    case 'draft':
      return msg`Play Draft`;
    case 'custom':
      return msg`Play Custom`;
    case 'ffa':
      return msg`Open table`;
    case 'stays':
      return inLine ? msg`Leave the line` : msg`Get in line`;
  }
}

/** Same setup, ignoring how the time control object was built. */
export function sameQueueSetup(a: ChaosQueueSetup, b: ChaosQueueSetup): boolean {
  const clock = (s: ChaosQueueSetup) => (s.timeControl ? `${s.timeControl.initialMs}+${s.timeControl.incrementMs}` : 'none');
  return mutatorsLabel(a.mutators) === mutatorsLabel(b.mutators) && clock(a) === clock(b);
}
