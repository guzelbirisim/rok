import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { lazy } from 'react';
import { CHAOS_RESULT_REASONS, DUEL_DEFAULT_MUTATORS, mutatorsLabel } from '../../chaos/labels';
import { chaosActiveSeats, chaosDraftStatus, chaosYourTurn } from '../../chaos/seats';
import { othersName } from '../../session/offers';
import { drawOffer } from '../shared/offers';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';

export const chaosInfo: ModeInfo<'chaos'> = {
  id: 'chaos',
  label: msg`Chaos Duel`,
  blurb: msg`Strange rules, one on one`,
  illustration: 'dizzyFace',
  tint: 'mint',
  seatsLabel: msg`1 v 1`,
  start: 'challenge',
  home: 'chaos',
  reasons: CHAOS_RESULT_REASONS,
  defaultConfig: {
    mutators: DUEL_DEFAULT_MUTATORS,
    timeControl: { initialMs: 10 * 60_000, incrementMs: 0 },
    color: 'random',
  },
  describeConfig: (config) => {
    const rules = mutatorsLabel(config.mutators);
    const clock = i18n._(describeTimeControl(config.timeControl));
    return msg`${rules} · ${clock}`;
  },
  howTo: {
    intro: msg`Chess with a twist. Each game picks its rules; they show as chips above the board. Tap one to read it.`,
    steps: [
      {
        illustration: 'dizzyFace',
        title: msg`Pick a twist`,
        text: msg`Tap Play Chaos for a surprise, or pick a tile: Guests, Fog, Atomic, Crazyhouse or Draft. Custom mixes them.`,
      },
      {
        illustration: 'partyPopper',
        title: msg`Guests`,
        text: msg`Pieces from other games join both armies.`,
        terms: ['amazon', 'cannon', 'mole', 'draughts-man', 'draughts-king'],
      },
      {
        illustration: 'sparkles',
        title: msg`Crazyhouse`,
        text: msg`Pieces you capture join your army. Drag one from your pocket onto the board.`,
      },
      { illustration: 'ghost', title: msg`Fog`, text: msg`You only see what your pieces can reach. Take the king to win.` },
      { illustration: 'crown', title: msg`How it ends`, text: msg`The rules decide: checkmate, a blown up king, three checks and more.` },
    ],
    tips: [msg`Every game is different: check the chips before your first move.`, msg`With Fog on, keep pieces near your king.`],
  },
  seatColor: (seatId) => (seatId === 'white' || seatId === 'black' ? seatId : undefined),
  ownsSeats: true,
  activeSeats: chaosActiveSeats,
  yourTurn: chaosYourTurn,
  statusText: chaosDraftStatus,
  // Winner stays picks the next pair itself; the server refuses rematches there.
  canRematch: (session) => !session.config.winnerStays,
  offers: (session, game, i18n) => {
    if (game.you === null || session.status !== 'active' || session.flagPending !== null) return [];
    if (game.drawOffer === null || game.drawOffer === game.you) return [];
    const name = othersName(session, i18n);
    return [drawOffer(game.drawOfferId, i18n._(msg`${name} offers a draw`))];
  },
  ReplayView: lazy(() => import('./ChaosReplay').then((m) => ({ default: m.ChaosReplay }))),
};
