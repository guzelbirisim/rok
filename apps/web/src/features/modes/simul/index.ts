import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';
import { simulHowTo } from './howTo';

export const simulInfo: ModeInfo<'simul'> = {
  id: 'simul',
  label: 'Simul',
  blurb: 'One player takes on everyone at once',
  illustration: 'people',
  tint: 'mint',
  seatsLabel: '1 v many',
  start: 'table',
  defaultConfig: { timeControl: null, colors: 'white' },
  describeConfig: (config) => (config.timeControl ? `${describeTimeControl(config.timeControl)}, host x2` : 'No clock'),
  // The host and at least 2 friends (the server's minOccupied).
  minPlayers: () => 3,
  ownsSeats: true,
  groupSeatsByTeam: true,
  teamLabel: (team) => (team === 'host' ? 'Host' : 'Friends'),
  teamTint: (team) => (team === 'host' ? 'yellow' : 'mint'),
  // Untimed boards have no running clock to tell whose turn it is: the host glows while any board
  // waits for them, a friend while their own board does.
  activeSeats: (session, game) =>
    session.status !== 'active'
      ? []
      : game.boards
          .filter((b) => b.outcome === null)
          .map((b) => (b.turn === b.hostColor ? 'host' : b.seat))
          .filter((seat, i, all) => all.indexOf(seat) === i),
  howTo: simulHowTo,
};
