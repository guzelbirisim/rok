import { msg } from '@lingui/core/macro';
import { lazy } from 'react';
import { tableSolo } from '../bughouse/solo';
import { drawOffer } from '../shared/offers';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo, ModeOffer } from '../types';
import { handBrainHowTo } from './howTo';
import { PIECE_LABELS, PIECE_NAMES } from './pieces';

export const handBrainInfo: ModeInfo<'handbrain'> = {
  id: 'handbrain',
  label: msg`Hand and brain`,
  blurb: msg`One thinks, one moves`,
  illustration: 'brain',
  tint: 'handbrain',
  seatsLabel: msg`2 v 2`,
  start: 'table',
  defaultConfig: { timeControl: { initialMs: 10 * 60_000, incrementMs: 0 } },
  describeConfig: (config) => describeTimeControl(config.timeControl),
  ownsSeats: true,
  // Three can play: the one alone on a team is brain and hand at once (2v1).
  minPlayers: () => 3,
  tableNote: (session) => {
    const solo = tableSolo(session.seats);
    if (!solo) return null;
    const name = solo.user.name;
    return solo.team === 'white'
      ? msg`2v1: ${name} plays White alone, as brain and hand at once. To change who plays alone, sit on the other team.`
      : msg`2v1: ${name} plays Black alone, as brain and hand at once. To change who plays alone, sit on the other team.`;
  },
  // The whole team is on turn: both partners' cards glow.
  activeSeats: (session, game) => (session.status === 'active' ? [`${game.turn}-brain`, `${game.turn}-hand`] : []),
  // The cue goes to whoever has to act: the brain picks, then the hand moves. The brain's call already
  // sounds for the hand, so the hand's cue doesn't chime too.
  yourTurn: (session, game) => {
    const you = game.you;
    if (session.status !== 'active' || !you || game.turn !== you.color) return null;
    if (you.solo) return { kind: 'move' };
    if (game.phase === 'pick') return you.role === 'brain' ? { kind: 'pick' } : null;
    return you.role === 'hand' ? { kind: 'move', quiet: true } : null;
  },
  seatColor: (seatId) => (seatId.startsWith('white') ? 'white' : 'black'),
  teamTint: (team) => (team === 'white' ? 'sky' : 'coral'),
  howTo: handBrainHowTo,
  // The other team's draw offer, and for a hand the brain's call: the piece to move now, or the one called ahead.
  offers: (session, game, i18n) => {
    const you = game.you;
    if (you === null || session.status !== 'active' || session.flagPending !== null || game.outcome) return [];
    const offers: ModeOffer<'handbrain'>[] = [];
    if (game.drawOffer !== null && game.drawOffer !== you.color)
      offers.push(drawOffer(game.drawOfferId, i18n._(msg`The other team offers a draw`)));
    if (you.role === 'hand' && !you.solo) {
      const ply = game.moves.length;
      if (game.turn === you.color && game.pick) {
        const piece = i18n._(PIECE_LABELS[game.pick]);
        offers.push({ key: `pick-${ply}`, kind: 'team', text: i18n._(msg`Your brain says: ${piece}`) });
      } else if (game.turn !== you.color && game.prePick) {
        const called = i18n._(PIECE_NAMES[game.prePick]);
        offers.push({ key: `prepick-${ply}-${game.prePick}`, kind: 'team', text: i18n._(msg`Your brain called ${called}`) });
      }
    }
    return offers;
  },
  ReplayView: lazy(() => import('./HandBrainReplay').then((m) => ({ default: m.HandBrainReplay }))),
  // Its games are plain chess, so the engine review still works.
  reviews: true,
};
