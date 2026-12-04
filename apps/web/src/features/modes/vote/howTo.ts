import type { IllustrationName } from '@/assets/illustrations';

/** How to play Vote chess, for the mode's HelpSheet. */
export const voteHowTo = {
  intro: 'Everyone on a team votes for a move. The move with the most votes is played.',
  steps: [
    {
      illustration: 'people',
      title: 'Pick a side',
      text: 'Join Team White or Team Black. Against the computer, everyone plays White together.',
    },
    {
      illustration: 'ballotBox',
      title: 'Vote for a move',
      text: "On your team's turn, move a piece on the board to vote. Arrows show your team's votes; thicker means more votes.",
    },
    {
      illustration: 'hourglass',
      title: 'Beat the timer',
      text: 'The vote ends when the timer runs out, or sooner once everyone has voted. You can change your vote until then.',
    },
    {
      illustration: 'crown',
      title: 'Most votes wins',
      text: 'In a tie, the move that got its vote first wins. If nobody votes, a random move is played.',
    },
    {
      illustration: 'trophy',
      title: 'How it ends',
      text: 'Checkmate or a draw ends the game, or your team can vote to resign with the flag button.',
    },
  ] satisfies { illustration: IllustrationName; title: string; text: string }[],
  tips: [
    'Always vote: a random move is almost never a good one.',
    'Talk it over in chat or voice before the timer runs out.',
    'The other team only sees how many voted, not what you picked.',
  ],
};
