import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { DEFAULT_BUGHOUSE_TIME_CONTROL } from '@rok/shared';
import { lazy } from 'react';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';
import { HINT_TEXTS } from './hintTexts';
import { tableSolo } from './solo';

/** Server teams are team1 (White on board 1) and team2; players see them by color. */
export const bughouseTeamLabel = (team: string): MessageDescriptor => (team === 'team1' ? msg`Team lime` : msg`Team pink`);

export const bughouseInfo: ModeInfo<'bughouse'> = {
  id: 'bughouse',
  label: msg`Bughouse`,
  blurb: msg`Pass pieces to your partner`,
  illustration: 'people',
  tint: 'bughouse',
  seatsLabel: msg`2 v 2`,
  start: 'table',
  defaultConfig: { timeControl: DEFAULT_BUGHOUSE_TIME_CONTROL },
  describeConfig: (config) => describeTimeControl(config.timeControl),
  howTo: {
    intro: msg`Two boards, two teams of two. Every piece you capture goes to your partner, who can drop it onto their board.`,
    steps: [
      {
        illustration: 'people',
        title: msg`You play as a team`,
        text: msg`You and your partner sit at different boards with opposite colors. If you are White on board 1, your partner is Black on board 2.`,
      },
      {
        illustration: 'handshake',
        title: msg`Captures go to your partner`,
        text: msg`When you capture a piece, it lands in your partner's pocket in their color. Pieces your partner captures land in yours.`,
      },
      {
        illustration: 'sparkles',
        title: msg`Drop a piece instead of moving`,
        text: msg`On your turn you can tap a piece in your pocket, then any empty square, to place it there. Pawns can never be dropped on the first or last row.`,
      },
      {
        illustration: 'hourglass',
        title: msg`Stuck? Wait for help`,
        text: msg`No move left? If a dropped piece could still block the check, or you just can't move, it isn't over: wait for your partner to send a piece. Your clock keeps running.`,
      },
      {
        illustration: 'trophy',
        title: msg`One board decides it`,
        text: msg`The match ends as soon as either board ends by checkmate, running out of time or resigning. Whoever wins that board wins for their team.`,
      },
    ],
    tips: [
      msg`Use the chat buttons to tell your partner which piece you need.`,
      msg`Careful with trades: a piece you lose goes to your opponent's partner.`,
      msg`A promoted pawn goes back to being a pawn when it gets captured.`,
      msg`All four clocks run at the same time, so play fast.`,
    ],
  },
  ownsSeats: true,
  // Three can play: the one alone on a team plays both of its boards (2v1).
  minPlayers: () => 3,
  tableNote: (session) => {
    const solo = tableSolo(session.seats);
    if (!solo) return null;
    const name = solo.user.name;
    const team = i18n._(bughouseTeamLabel(solo.team));
    return msg`2v1: ${name} plays both boards for ${team}, one clock on each. To change who plays alone, sit on the other team.`;
  },
  seatColor: (seatId) => (seatId.endsWith('white') ? 'white' : seatId.endsWith('black') ? 'black' : undefined),
  teamTint: (team) => (team === 'team1' ? 'green' : 'pink'),
  teamLabel: bughouseTeamLabel,
  // The partner's newest quick-chat line ("I need a knight"), as a notice over the board.
  offers: (session, game, lang) => {
    const you = game.you;
    if (!you || you.seats.length > 1 || session.status !== 'active') return [];
    const partnerSeat = game.boards[you.board === 'a' ? 'b' : 'a'].seats[you.color === 'white' ? 'black' : 'white'];
    const hint = game.hints.findLast((h) => h.seat === partnerSeat);
    if (!hint) return [];
    const name = session.seats.find((s) => s.id === partnerSeat)?.user?.name ?? lang._(msg`Partner`);
    const words = lang._(HINT_TEXTS[hint.hint]);
    return [{ key: `hint-${hint.id}`, kind: 'team', text: lang._(msg`${name}: ${words}`) }];
  },
  ReplayView: lazy(() => import('./BughouseReplay').then((m) => ({ default: m.BughouseReplay }))),
};
