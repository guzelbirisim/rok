import { msg } from '@lingui/core/macro';
import { lazy } from 'react';
import { tableSolo } from '../bughouse/solo';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';
import { handBrainHowTo } from './howTo';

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
  // The whole team is on turn: both partners glow and see "Your move".
  activeSeats: (session, game) => (session.status === 'active' ? [`${game.turn}-brain`, `${game.turn}-hand`] : []),
  seatColor: (seatId) => (seatId.startsWith('white') ? 'white' : 'black'),
  teamTint: (team) => (team === 'white' ? 'sky' : 'coral'),
  howTo: handBrainHowTo,
  ReplayView: lazy(() => import('./HandBrainReplay').then((m) => ({ default: m.HandBrainReplay }))),
  // Its games are plain chess, so the engine review still works.
  reviews: true,
};
