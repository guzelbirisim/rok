import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';

export const standardInfo: ModeInfo<'standard'> = {
  id: 'standard',
  label: 'Chess',
  blurb: 'The classic',
  illustration: 'crossedSwords',
  tint: 'play',
  seatsLabel: '1v1',
  start: 'challenge',
  defaultConfig: { timeControl: { initialMs: 3 * 60_000, incrementMs: 2_000 }, color: 'random' },
  describeConfig: (config) => describeTimeControl(config.timeControl),
  activeSeats: (session, game) => (session.status === 'active' ? [game.turn] : []),
  seatColor: (seatId) => (seatId === 'white' || seatId === 'black' ? seatId : undefined),
};
