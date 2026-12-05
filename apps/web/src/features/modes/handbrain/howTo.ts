import { msg } from '@lingui/core/macro';
import type { ModeHowTo } from '../types';

/** How to play Hand and brain, for the mode's HelpSheet. */
export const handBrainHowTo: ModeHowTo = {
  intro: msg`Two teams of two. One player on each team thinks, the other moves.`,
  steps: [
    {
      illustration: 'people',
      title: msg`Brain and hand`,
      text: msg`Each team has a brain and a hand. White moves first, like in normal chess.`,
    },
    {
      illustration: 'brain',
      title: msg`The brain picks a piece`,
      text: msg`On your team's turn, the brain taps a piece type, like Knight. Only pieces that can move light up.`,
    },
    {
      illustration: 'raisedHand',
      title: msg`The hand moves it`,
      text: msg`The hand must move a piece of that type. Which one and where is up to the hand.`,
    },
    {
      illustration: 'hourglass',
      title: msg`One clock per team`,
      text: msg`Your team's clock runs while the brain picks and while the hand moves.`,
    },
    {
      illustration: 'trophy',
      title: msg`Win together`,
      text: msg`Checkmate wins for the whole team. Either partner can offer a draw or resign for the team.`,
    },
  ],
  tips: [
    msg`Brain: name the piece that has the best move, and keep the plan to yourself.`,
    msg`Hand: with that piece, look for checks and captures first.`,
    msg`Swap roles in the rematch to try both jobs.`,
  ],
};
