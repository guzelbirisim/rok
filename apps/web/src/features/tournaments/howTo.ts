import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { TournamentFormat } from '@rok/shared';
import type { HelpContent } from '@/ui/kit';

export interface FormatHelp extends HelpContent {
  /** One line for pickers. */
  summary: MessageDescriptor;
}

/** What each tournament format is, for the create sheet and the "How it works" sheet. */
export const FORMAT_HELP: Record<TournamentFormat, FormatHelp> = {
  arena: {
    title: msg`How an Arena works`,
    illustration: 'fire',
    summary: msg`Play as many games as you can before the timer ends. Win 2, draw 1. Two wins in a row and your games count double!`,
    intro: msg`A race against the clock: play as many games as you can before the Arena ends.`,
    steps: [
      {
        illustration: 'crossedSwords',
        title: msg`Games start by themselves`,
        text: msg`When you are free, you get paired with someone free who has a similar score. Your game opens on its own.`,
      },
      {
        illustration: 'trophy',
        title: msg`Score points`,
        text: msg`A win is 2 points, a draw 1, a loss 0. Aborted games don't count.`,
        terms: ['draw', 'abort'],
      },
      {
        illustration: 'fire',
        title: msg`Get on fire`,
        text: msg`Win two games in a row and you catch fire: every game after that counts double until you don't win.`,
      },
      {
        illustration: 'sleeping',
        title: msg`Take a break`,
        text: msg`Pause to stop getting new games, and resume when you are ready. Leave to stop for good; you keep your points.`,
      },
      {
        illustration: 'hourglass',
        title: msg`The finish`,
        text: msg`When the timer runs out no new games start. Games still going finish and count, then the podium appears.`,
      },
    ],
    tips: [
      msg`Join late? No problem, you can jump in until the timer ends.`,
      msg`Quick wins keep you on fire, so don't drag out a won game.`,
      msg`Keep the tournament open so you never miss your next game.`,
    ],
  },
  roundRobin: {
    title: msg`How a Round robin works`,
    illustration: 'crossedSwords',
    summary: msg`Everyone plays everyone once, one round at a time. Win 1, draw ½. Most points wins.`,
    intro: msg`Everyone plays everyone exactly once, so the best player really comes out on top.`,
    steps: [
      {
        illustration: 'people',
        title: msg`Rounds`,
        text: msg`Each round, every player gets one game. With an odd number of players, one person sits out (a bye).`,
      },
      {
        illustration: 'hourglass',
        title: msg`Wait for the round`,
        text: msg`The next round starts when every game of this round is done. Your next game opens on its own.`,
      },
      {
        illustration: 'trophy',
        title: msg`Score points`,
        text: msg`A win is 1 point, a draw ½, a loss 0. After the last round, most points wins.`,
        terms: ['draw'],
      },
      {
        illustration: 'handshake',
        title: msg`Ties`,
        text: msg`Tied players are split by who beat the stronger players (Sonneborn-Berger), then by the game they played each other.`,
      },
      {
        illustration: 'wavingHand',
        title: msg`Leaving`,
        text: msg`If you leave after it starts, your game now and every game left count as losses.`,
      },
    ],
    tips: [
      msg`Colors are balanced: everyone gets about as many whites as blacks.`,
      msg`The host can start the next round early if a game is stuck. Keep your game open so it counts for you.`,
    ],
  },
};

/** Plain-words explanations for the "?" hints on the tournament screens. */
export const HINTS = {
  arenaLength: msg`How long new games keep starting. Games still going when time is up still count.`,
  arenaStart: msg`"When I say" waits for you to press Start. Otherwise it starts by itself after the countdown.`,
  players: msg`Everyone you pick plays everyone else once. Pick 3 to 10 people who are in this room.`,
  arenaPoints: msg`Win 2, draw 1, loss 0. After two wins in a row you are on fire (flame) and games count double until you don't win. The small numbers are each game's score, newest last.`,
  roundRobinPoints: msg`Win 1, draw ½, loss 0. SB (Sonneborn-Berger) breaks ties: you get your opponents' scores for every win and half for every draw, so beating strong players counts more.`,
  crosstable: msg`Read across a row: that player's result against each opponent. A blue dot is a game being played now. F means it was decided without playing.`,
  pauseLeave: msg`Pause: no new games until you resume. Leave: stop playing. In an Arena you keep your points and can join again.`,
} as const;
