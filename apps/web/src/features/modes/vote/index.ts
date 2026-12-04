import type { ModeInfo } from '../types';
import { voteHowTo } from './howTo';

export const voteInfo: ModeInfo<'vote'> = {
  id: 'vote',
  label: 'Vote chess',
  blurb: 'The crowd picks the move',
  illustration: 'ballotBox',
  tint: 'vote',
  seatsLabel: 'Everyone',
  start: 'table',
  defaultConfig: { opponent: 'team', engineLevel: 3, voteSeconds: 30 },
  describeConfig: (config) =>
    `${config.opponent === 'computer' ? `vs computer ${config.engineLevel}` : 'Teams'}, ${config.voteSeconds}s votes`,
  minPlayers: (config) => (config.opponent === 'team' ? 2 : 1),
  ownsSeats: true,
  // The voting team is on turn, so its members see "Your move" and glow.
  activeSeats: (session, game) => (session.status === 'active' && game.phase === 'voting' ? game.members[game.turn] : []),
  seatColor: (seatId) => (seatId.startsWith('black') ? 'black' : 'white'),
  teamTint: (team) => (team === 'white' ? 'sky' : 'coral'),
  howTo: voteHowTo,
  groupSeatsByTeam: true,
};
