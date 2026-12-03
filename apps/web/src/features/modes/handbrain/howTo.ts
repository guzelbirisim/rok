import type { IllustrationName } from '@/assets/illustrations';

/** How to play Hand and brain, for the mode's HelpSheet. */
export const handBrainHowTo = {
  intro: 'Two teams of two. One player on each team thinks, the other moves.',
  steps: [
    {
      illustration: 'people',
      title: 'Brain and hand',
      text: 'Each team has a brain and a hand. White moves first, like in normal chess.',
    },
    {
      illustration: 'brain',
      title: 'The brain picks a piece',
      text: "On your team's turn, the brain taps a piece type, like Knight. Only pieces that can move light up.",
    },
    {
      illustration: 'raisedHand',
      title: 'The hand moves it',
      text: 'The hand must move a piece of that type. Which one and where is up to the hand.',
    },
    {
      illustration: 'hourglass',
      title: 'One clock per team',
      text: "Your team's clock runs while the brain picks and while the hand moves.",
    },
    {
      illustration: 'trophy',
      title: 'Win together',
      text: 'Checkmate wins for the whole team. Either partner can offer a draw or resign for the team.',
    },
  ] satisfies { illustration: IllustrationName; title: string; text: string }[],
  tips: [
    'Brain: name the piece that has the best move, and keep the plan to yourself.',
    'Hand: with that piece, look for checks and captures first.',
    'Swap roles in the rematch to try both jobs.',
  ],
};
