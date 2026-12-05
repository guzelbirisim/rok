import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { lazy } from 'react';
import type { Tint } from '@/ui/kit/tints';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeHowTo, ModeInfo } from '../types';
import { ARMY_NAMES, TEAM_NAMES } from './names';

/** Seat accents match the armies; Teams pairs get the color between their two armies. */
const TEAM_TINTS: Record<string, Tint> = {
  red: 'coral',
  blue: 'blue',
  yellow: 'yellow',
  green: 'green',
  'red-yellow': 'orange',
  'blue-green': 'sky',
};

/** The "How to play" sheet: goal, a turn, the special rules, how it ends. */
const HOW_TO: ModeHowTo = {
  intro: msg`Four armies share one big board shaped like a plus sign. Everyone plays at once, one move at a time. With three players it is a 1v1v1 and one corner stays empty.`,
  steps: [
    {
      illustration: 'fourLeafClover',
      title: msg`Your army is at the bottom`,
      text: msg`Red, Blue, Yellow and Green each start on their own side. Turns go clockwise: Red, then Blue, then Yellow, then Green.`,
    },
    {
      illustration: 'crossedSwords',
      title: msg`Pieces move like normal chess`,
      text: msg`Pawns walk toward the middle. They become a queen on your 8th row in Free for all, or the 11th row in Teams. Any opponent can put you in check.`,
    },
    {
      illustration: 'trophy',
      title: msg`Free for all: collect points`,
      text: msg`Take pieces for points: pawn 1, knight 3, bishop 5, rook 5, queen 9 (a promoted queen is 1). Checkmate a player for 20. Checking two kings with one move is worth 5.`,
    },
    {
      illustration: 'ghost',
      title: msg`Grey armies`,
      text: msg`A checkmated player is out and their army turns grey. Grey pieces never move and are worth 0. If someone resigns or runs out of time, their king keeps wandering on its own.`,
    },
    {
      illustration: 'handshake',
      title: msg`Teams`,
      text: msg`Red and Yellow play against Blue and Green. You can never take your partner. The first team to checkmate one opponent wins. A stuck player who is not in check means a draw.`,
    },
    {
      illustration: 'crown',
      title: msg`How it ends`,
      text: msg`Free for all ends when one player is left; they get 20 for every wandering king. Most points wins. With two players left, the leader can press Claim win once nobody can catch up.`,
    },
  ],
  tips: [
    msg`Don't pick a fight with one player: the other two get free shots at you both.`,
    msg`Keep your king safe early. Three armies can reach it.`,
    msg`Premoves help in a big game: while the others play, tap a piece and a square to queue your next move.`,
    msg`In Teams, keep an eye on your partner's king. Sometimes you can block a mate before their turn comes.`,
  ],
};

export const fourplayerInfo: ModeInfo<'fourplayer'> = {
  id: 'fourplayer',
  howTo: HOW_TO,
  label: msg`4 Player Chess`,
  blurb: msg`Four armies, one board`,
  illustration: 'fourLeafClover',
  tint: 'fourplayer',
  seatsLabel: msg`3 or 4 players`,
  start: 'table',
  defaultConfig: { variant: 'ffa', timeControl: { initialMs: 10 * 60_000, incrementMs: 0 } },
  describeConfig: (config) => {
    const variant = i18n._(config.variant === 'teams' ? msg`Teams` : msg`Free for all`);
    const clock = i18n._(describeTimeControl(config.timeControl));
    return msg`${variant} · ${clock}`;
  },
  minPlayers: (config) => (config.variant === 'teams' ? 4 : 3),
  ownsSeats: true,
  activeSeats: (session, game) => (session.status === 'active' && game.turn ? [game.turn] : []),
  teamTint: (team) => TEAM_TINTS[team] ?? 'fourplayer',
  teamLabel: (team) => TEAM_NAMES[team] ?? (ARMY_NAMES as Record<string, MessageDescriptor | undefined>)[team] ?? msg`${team}`,
  reasons: { 'king-captured': msg`by taking a king`, claim: msg`by claiming the win` },
  // Three at a free-for-all table play a 1v1v1: say so before the host starts.
  tableNote: (session) =>
    session.config.variant === 'ffa' && session.seats.filter((s) => s.user).length === 3
      ? msg`Three players: this is a 1v1v1. The empty seat's corner starts with no pieces.`
      : null,
  ReplayView: lazy(() => import('./FourPlayerReplay').then((m) => ({ default: m.FourPlayerReplay }))),
};
