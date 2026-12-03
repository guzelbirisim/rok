import type { Tint } from '@/ui/kit/tints';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeHowTo, ModeInfo } from '../types';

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
  intro: 'Four armies share one big board shaped like a plus sign. Everyone plays at once, one move at a time.',
  steps: [
    {
      illustration: 'fourLeafClover',
      title: 'Your army is at the bottom',
      text: 'Red, Blue, Yellow and Green each start on their own side. Turns go clockwise: Red, then Blue, then Yellow, then Green.',
    },
    {
      illustration: 'crossedSwords',
      title: 'Pieces move like normal chess',
      text: 'Pawns walk toward the middle. They become a queen on your 8th row in Free for all, or the 11th row in Teams. Any opponent can put you in check.',
    },
    {
      illustration: 'trophy',
      title: 'Free for all: collect points',
      text: 'Take pieces for points: pawn 1, knight 3, bishop 5, rook 5, queen 9 (a promoted queen is 1). Checkmate a player for 20. Checking two kings with one move is worth 5.',
    },
    {
      illustration: 'ghost',
      title: 'Grey armies',
      text: 'A checkmated player is out and their army turns grey. Grey pieces never move and are worth 0. If someone resigns or runs out of time, their king keeps wandering on its own.',
    },
    {
      illustration: 'handshake',
      title: 'Teams',
      text: 'Red and Yellow play against Blue and Green. You can never take your partner. The first team to checkmate one opponent wins. A stuck player who is not in check means a draw.',
    },
    {
      illustration: 'crown',
      title: 'How it ends',
      text: 'Free for all ends when one player is left; they get 20 for every wandering king. Most points wins. With two players left, the leader can press Claim win once nobody can catch up.',
    },
  ],
  tips: [
    "Don't pick a fight with one player: the other two get free shots at you both.",
    'Keep your king safe early. Three armies can reach it.',
    "In Teams, keep an eye on your partner's king. Sometimes you can block a mate before their turn comes.",
  ],
};

export const fourplayerInfo: ModeInfo<'fourplayer'> = {
  id: 'fourplayer',
  howTo: HOW_TO,
  label: '4 Player Chess',
  blurb: 'Four armies, one board',
  illustration: 'fourLeafClover',
  tint: 'fourplayer',
  seatsLabel: '4 players',
  start: 'table',
  defaultConfig: { variant: 'ffa', timeControl: { initialMs: 10 * 60_000, incrementMs: 0 } },
  describeConfig: (config) => `${config.variant === 'teams' ? 'Teams' : 'Free for all'} · ${describeTimeControl(config.timeControl)}`,
  minPlayers: (config) => (config.variant === 'teams' ? 4 : 3),
  ownsSeats: true,
  activeSeats: (session, game) => (session.status === 'active' && game.turn ? [game.turn] : []),
  teamTint: (team) => TEAM_TINTS[team] ?? 'fourplayer',
};
