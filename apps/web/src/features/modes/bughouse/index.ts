import { DEFAULT_BUGHOUSE_TIME_CONTROL } from '@chessdc/shared';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';

export const bughouseInfo: ModeInfo<'bughouse'> = {
  id: 'bughouse',
  label: 'Bughouse',
  blurb: 'Pass pieces to your partner',
  illustration: 'people',
  tint: 'bughouse',
  seatsLabel: '2v2',
  start: 'table',
  defaultConfig: { timeControl: DEFAULT_BUGHOUSE_TIME_CONTROL },
  describeConfig: (config) => describeTimeControl(config.timeControl),
  ownsSeats: true,
  seatColor: (seatId) => (seatId.endsWith('white') ? 'white' : seatId.endsWith('black') ? 'black' : undefined),
};
