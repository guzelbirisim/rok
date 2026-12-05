import { msg } from '@lingui/core/macro';
import { DEFAULT_BUGHOUSE_TIME_CONTROL } from '@rok/shared';
import { lazy } from 'react';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';
import { tableSolo } from './solo';

const teamLabel = (team: string) => (team === 'team1' ? 'Team lime' : 'Team pink');

export const bughouseInfo: ModeInfo<'bughouse'> = {
  id: 'bughouse',
  label: 'Bughouse',
  blurb: 'Pass pieces to your partner',
  illustration: 'people',
  tint: 'bughouse',
  seatsLabel: '2 v 2',
  start: 'table',
  defaultConfig: { timeControl: DEFAULT_BUGHOUSE_TIME_CONTROL },
  describeConfig: (config) => describeTimeControl(config.timeControl),
  howTo: {
    intro: 'Two boards, two teams of two. Every piece you capture goes to your partner, who can drop it onto their board.',
    steps: [
      {
        illustration: 'people',
        title: 'You play as a team',
        text: 'You and your partner sit at different boards with opposite colors. If you are White on board 1, your partner is Black on board 2.',
      },
      {
        illustration: 'handshake',
        title: 'Captures go to your partner',
        text: "When you capture a piece, it lands in your partner's pocket in their color. Pieces your partner captures land in yours.",
      },
      {
        illustration: 'sparkles',
        title: 'Drop a piece instead of moving',
        text: 'On your turn you can tap a piece in your pocket, then any empty square, to place it there. Pawns can never be dropped on the first or last row.',
      },
      {
        illustration: 'hourglass',
        title: 'Stuck? Wait for help',
        text: "No move left? If a dropped piece could still block the check, or you just can't move, it isn't over: wait for your partner to send a piece. Your clock keeps running.",
      },
      {
        illustration: 'trophy',
        title: 'One board decides it',
        text: 'The match ends as soon as either board ends by checkmate, running out of time or resigning. Whoever wins that board wins for their team.',
      },
    ],
    tips: [
      'Use the chat buttons to tell your partner which piece you need.',
      "Careful with trades: a piece you lose goes to your opponent's partner.",
      'A promoted pawn goes back to being a pawn when it gets captured.',
      'All four clocks run at the same time, so play fast.',
    ],
  },
  ownsSeats: true,
  // Three can play: the one alone on a team plays both of its boards (2v1).
  minPlayers: () => 3,
  tableNote: (session) => {
    const solo = tableSolo(session.seats);
    if (!solo) return null;
    const name = solo.user.name;
    const team = teamLabel(solo.team);
    return msg`2v1: ${name} plays both boards for ${team}, one clock on each. To change who plays alone, sit on the other team.`;
  },
  seatColor: (seatId) => (seatId.endsWith('white') ? 'white' : seatId.endsWith('black') ? 'black' : undefined),
  // Server teams are team1 (White on board 1) and team2; players see them by color.
  teamTint: (team) => (team === 'team1' ? 'green' : 'pink'),
  teamLabel,
  ReplayView: lazy(() => import('./BughouseReplay').then((m) => ({ default: m.BughouseReplay }))),
};
