import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';
import { handBrainHowTo } from './howTo';

export const handBrainInfo: ModeInfo<'handbrain'> = {
  id: 'handbrain',
  label: 'Hand and brain',
  blurb: 'One thinks, one moves',
  illustration: 'brain',
  tint: 'handbrain',
  seatsLabel: '2 v 2',
  start: 'table',
  defaultConfig: { timeControl: { initialMs: 10 * 60_000, incrementMs: 0 } },
  describeConfig: (config) => describeTimeControl(config.timeControl),
  ownsSeats: true,
  // The whole team is on turn: both partners glow and see "Your move".
  activeSeats: (session, game) => (session.status === 'active' ? [`${game.turn}-brain`, `${game.turn}-hand`] : []),
  seatColor: (seatId) => (seatId.startsWith('white') ? 'white' : 'black'),
  teamTint: (team) => (team === 'white' ? 'sky' : 'coral'),
  howTo: handBrainHowTo,
};
