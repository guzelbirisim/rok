import { lazy } from 'react';
import { CHAOS_RESULT_REASONS, DUEL_DEFAULT_MUTATORS, mutatorsLabel } from '../../chaos/labels';
import { chaosActiveSeats, chaosDraftStatus } from '../../chaos/seats';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';

export const chaosInfo: ModeInfo<'chaos'> = {
  id: 'chaos',
  label: 'Chaos Duel',
  blurb: 'Strange rules, one on one',
  illustration: 'dizzyFace',
  tint: 'mint',
  seatsLabel: '1 v 1',
  start: 'challenge',
  home: 'chaos',
  reasons: CHAOS_RESULT_REASONS,
  defaultConfig: {
    mutators: DUEL_DEFAULT_MUTATORS,
    timeControl: { initialMs: 10 * 60_000, incrementMs: 0 },
    color: 'random',
  },
  describeConfig: (config) => `${mutatorsLabel(config.mutators)} · ${describeTimeControl(config.timeControl)}`,
  howTo: {
    intro: 'Chess with a twist. Each game picks its rules; they show as chips above the board. Tap one to read it.',
    steps: [
      {
        illustration: 'dizzyFace',
        title: 'Pick a twist',
        text: 'Tap Play Chaos for a surprise, or pick a tile: Guests, Fog, Atomic, Crazyhouse or Draft. Custom mixes them.',
      },
      {
        illustration: 'partyPopper',
        title: 'Guests',
        text: 'Pieces from other games join both armies.',
        terms: ['amazon', 'cannon', 'pac-man', 'draughts-man', 'draughts-king'],
      },
      {
        illustration: 'sparkles',
        title: 'Crazyhouse',
        text: 'Pieces you capture join your army. Drag one from your pocket onto the board.',
      },
      { illustration: 'ghost', title: 'Fog', text: 'You only see what your pieces can reach. Take the king to win.' },
      { illustration: 'crown', title: 'How it ends', text: 'The rules decide: checkmate, a blown up king, three checks and more.' },
    ],
    tips: ['Every game is different: check the chips before your first move.', 'With Fog on, keep pieces near your king.'],
  },
  seatColor: (seatId) => (seatId === 'white' || seatId === 'black' ? seatId : undefined),
  ownsSeats: true,
  activeSeats: chaosActiveSeats,
  statusText: chaosDraftStatus,
  // Winner stays picks the next pair itself; the server refuses rematches there.
  canRematch: (session) => !session.config.winnerStays,
  ReplayView: lazy(() => import('./ChaosReplay').then((m) => ({ default: m.ChaosReplay }))),
};
