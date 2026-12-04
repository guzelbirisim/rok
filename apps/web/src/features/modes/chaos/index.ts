import { CHAOS_RESULT_REASONS, DUEL_DEFAULT_MUTATORS, mutatorsLabel } from '../../chaos/labels';
import { chaosActiveSeats, chaosDraftStatus } from '../../chaos/seats';
import { describeTimeControl } from '../shared/timeControl';
import type { ModeInfo } from '../types';

export const chaosInfo: ModeInfo<'chaos'> = {
  id: 'chaos',
  label: 'Chaos Duel',
  blurb: 'Strange rules, one on one',
  illustration: 'dizzyFace',
  tint: 'mint',
  seatsLabel: '1 v 1',
  start: 'challenge',
  home: 'chaos',
  reasons: CHAOS_RESULT_REASONS,
  defaultConfig: {
    mutators: DUEL_DEFAULT_MUTATORS,
    timeControl: { initialMs: 10 * 60_000, incrementMs: 0 },
    color: 'random',
  },
  describeConfig: (config) => `${mutatorsLabel(config.mutators)} · ${describeTimeControl(config.timeControl)}`,
  howTo: {
    intro:
      'Chess with a twist or three. Each game picks its mutators: a rule from the roulette, guest pieces, fog and a draft. They show as chips above the board; tap one to read it.',
    steps: [
      {
        illustration: 'dizzyFace',
        title: 'Rule roulette',
        text: 'Every game plays one rule set: Standard, King of the Hill, Three-check, Atomic, Antichess, Crazyhouse, Horde or Chess960. Pick one, or roll the dice.',
      },
      {
        illustration: 'partyPopper',
        title: 'Guests',
        text: 'Pieces from other games join both armies: the Amazon, the Cannon, Pac-Man and Draughts men.',
        terms: ['amazon', 'cannon', 'pac-man', 'draughts-man', 'draughts-king'],
      },
      {
        illustration: 'ghost',
        title: 'Fog',
        text: 'You only see what your pieces can reach. There is no check: take the king to win.',
      },
      {
        illustration: 'key',
        title: 'Draft',
        text: 'Buy your own army with 39 points in 60 seconds, then set it up on your first two rows. The other side stays secret until the game starts.',
      },
      {
        illustration: 'crown',
        title: 'How it ends',
        text: 'The rule set decides: checkmate, blowing up a king, reaching the hill, three checks and so on. The result panel says how it was won.',
      },
    ],
    tips: [
      'Read the chips before your first move: every game is different.',
      'With Fog on, keep pieces near your king so you can see who sneaks up.',
    ],
  },
  seatColor: (seatId) => (seatId === 'white' || seatId === 'black' ? seatId : undefined),
  ownsSeats: true,
  activeSeats: chaosActiveSeats,
  statusText: chaosDraftStatus,
  // Winner stays picks the next pair itself; the server refuses rematches there.
  canRematch: (session) => !session.config.winnerStays,
  replays: false,
};
