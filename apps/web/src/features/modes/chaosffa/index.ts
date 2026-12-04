import type { Tint } from '@/ui/kit/tints';
import { CHAOS_RESULT_REASONS, FFA_DEFAULT_MUTATORS, mutatorsLabel } from '../../chaos/labels';
import { chaosActiveSeats, chaosDraftStatus } from '../../chaos/seats';
import type { ModeInfo } from '../types';

const ARMY_TINTS: Record<string, Tint> = { red: 'coral', blue: 'blue', yellow: 'yellow', green: 'green' };

export const chaosFfaInfo: ModeInfo<'chaosffa'> = {
  id: 'chaosffa',
  label: 'Chaos Free-for-all',
  blurb: 'Three or four kings, one board',
  illustration: 'crown',
  tint: 'mint',
  seatsLabel: '3 or 4',
  start: 'table',
  home: 'chaos',
  reasons: CHAOS_RESULT_REASONS,
  defaultConfig: { mutators: FFA_DEFAULT_MUTATORS },
  describeConfig: (config) => mutatorsLabel(config.mutators),
  minPlayers: () => 3,
  howTo: {
    intro:
      'Three or four armies on one plus-shaped board, everyone for themselves. Take a king to knock its player out. The last king standing wins.',
    steps: [
      {
        illustration: 'fourLeafClover',
        title: 'Your army is at the bottom',
        text: 'Turns go clockwise around the board. With three players one side stays empty.',
      },
      {
        illustration: 'hourglass',
        title: '30 seconds a move',
        text: 'Each move has its own 30 second timer. If it runs out, a random move is played for you.',
      },
      {
        illustration: 'crossedSwords',
        title: 'No check',
        text: 'Kings can walk into danger and nobody has to escape check. Take a king and that player is out. Pawns become queens on the middle row.',
      },
      {
        illustration: 'ghost',
        title: 'Grey stones',
        text: 'A player who is out, resigns or has no move leaves their pieces behind as grey stones. They block the way and can be taken, but never move.',
        terms: ['grey-stone'],
      },
      {
        illustration: 'partyPopper',
        title: 'Mutators',
        text: 'Standard or Atomic rules, plus Guests, Fog and Draft if the host turned them on. Tap a chip above the board to read it.',
        terms: ['amazon', 'cannon', 'pac-man', 'draughts-man'],
      },
      { illustration: 'crown', title: 'How it ends', text: 'The last king on the board wins.' },
    ],
    tips: [
      "Don't pick a fight with one player: the others get free shots at you both.",
      'Guard your king from every side. Anyone can reach it.',
    ],
  },
  ownsSeats: true,
  activeSeats: chaosActiveSeats,
  statusText: chaosDraftStatus,
  replays: false,
  teamTint: (team) => ARMY_TINTS[team] ?? 'mint',
};
