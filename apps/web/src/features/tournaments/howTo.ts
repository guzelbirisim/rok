import type { TournamentFormat } from '@chessdc/shared';
import type { HelpContent } from '@/ui/kit';

export interface FormatHelp extends HelpContent {
  /** One line for pickers. */
  summary: string;
}

/** What each tournament format is, for the create sheet and the "How it works" sheet. */
export const FORMAT_HELP: Record<TournamentFormat, FormatHelp> = {
  arena: {
    title: 'How an Arena works',
    illustration: 'fire',
    summary: 'Play as many games as you can before the timer ends. Win 2, draw 1. Two wins in a row and your games count double!',
    intro: 'A race against the clock: play as many games as you can before the Arena ends.',
    steps: [
      {
        illustration: 'crossedSwords',
        title: 'Games start by themselves',
        text: 'When you are free, you get paired with someone free who has a similar score. Your game opens on its own.',
      },
      {
        illustration: 'trophy',
        title: 'Score points',
        text: "A win is 2 points, a draw 1, a loss 0. Aborted games don't count.",
        terms: ['draw', 'abort'],
      },
      {
        illustration: 'fire',
        title: 'Get on fire',
        text: "Win two games in a row and you catch fire: every game after that counts double until you don't win.",
      },
      {
        illustration: 'sleeping',
        title: 'Take a break',
        text: 'Pause to stop getting new games, and resume when you are ready. Leave to stop for good; you keep your points.',
      },
      {
        illustration: 'hourglass',
        title: 'The finish',
        text: 'When the timer runs out no new games start. Games still going finish and count, then the podium appears.',
      },
    ],
    tips: [
      'Join late? No problem, you can jump in until the timer ends.',
      "Quick wins keep you on fire, so don't drag out a won game.",
      'Keep the tournament open so you never miss your next game.',
    ],
  },
  roundRobin: {
    title: 'How a Round robin works',
    illustration: 'crossedSwords',
    summary: 'Everyone plays everyone once, one round at a time. Win 1, draw ½. Most points wins.',
    intro: 'Everyone plays everyone exactly once, so the best player really comes out on top.',
    steps: [
      {
        illustration: 'people',
        title: 'Rounds',
        text: 'Each round, every player gets one game. With an odd number of players, one person sits out (a bye).',
      },
      {
        illustration: 'hourglass',
        title: 'Wait for the round',
        text: 'The next round starts when every game of this round is done. Your next game opens on its own.',
      },
      {
        illustration: 'trophy',
        title: 'Score points',
        text: 'A win is 1 point, a draw ½, a loss 0. After the last round, most points wins.',
        terms: ['draw'],
      },
      {
        illustration: 'handshake',
        title: 'Ties',
        text: 'Tied players are split by who beat the stronger players (Sonneborn-Berger), then by the game they played each other.',
      },
      {
        illustration: 'wavingHand',
        title: 'Leaving',
        text: 'If you leave after it starts, your game now and every game left count as losses.',
      },
    ],
    tips: [
      'Colors are balanced: everyone gets about as many whites as blacks.',
      'The host can start the next round early if a game is stuck. Keep your game open so it counts for you.',
    ],
  },
};

/** Plain-words explanations for the "?" hints on the tournament screens. */
export const HINTS = {
  arenaLength: 'How long new games keep starting. Games still going when time is up still count.',
  arenaStart: '"When I say" waits for you to press Start. Otherwise it starts by itself after the countdown.',
  players: 'Everyone you pick plays everyone else once. Pick 3 to 10 people who are in this room.',
  arenaPoints:
    "Win 2, draw 1, loss 0. After two wins in a row you are on fire (flame) and games count double until you don't win. The small numbers are each game's score, newest last.",
  roundRobinPoints:
    "Win 1, draw ½, loss 0. SB (Sonneborn-Berger) breaks ties: you get your opponents' scores for every win and half for every draw, so beating strong players counts more.",
  crosstable:
    "Read across a row: that player's result against each opponent. A blue dot is a game being played now. F means it was decided without playing.",
  pauseLeave: 'Pause: no new games until you resume. Leave: stop playing. In an Arena you keep your points and can join again.',
} as const;
