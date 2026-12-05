import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { BughouseBoardId, BughouseView, GameResult } from '@rok/shared';
import { bughouseBoardOutcome } from '../../session/finalPosition';

type Outcome = BughouseView['outcome'];

/**
 * What to mark on one board once the match is over. The board where it ended shows how (a mated king,
 * "Out of time"); the other board shows the same team result with a neutral badge and the winner's king
 * in gold, since nothing happened on it. Null while the game is on, or when it was aborted.
 */
export function boardEndOutcome(outcome: Outcome, board: BughouseBoardId): { result: GameResult | null; termination: string } | null {
  if (!outcome || outcome.reason === 'aborted') return null;
  if (outcome.board === board) return bughouseBoardOutcome(outcome, board);
  if (!outcome.winner) return { result: '1/2-1/2', termination: 'other-board' };
  // Team 1 plays White on board A and Black on board B.
  const whiteWon = (outcome.winner === 'team1') === (board === 'a');
  return { result: whiteWon ? '1-0' : '0-1', termination: 'other-board' };
}

/**
 * The banner on the board where the match did not end, saying why it's over: "Checkmate on the other
 * board. Team lime wins." Null on the deciding board, while the game is on, and for aborted games.
 */
export function otherBoardNote(outcome: Outcome, board: BughouseBoardId, teamLabel: (team: string) => string): MessageDescriptor | null {
  if (!outcome || outcome.reason === 'aborted' || outcome.board === board) return null;
  if (!outcome.winner) return msg`Time ran out on both boards. It's a draw.`;
  const team = teamLabel(outcome.winner);
  switch (outcome.reason) {
    case 'checkmate':
      return msg`Checkmate on the other board. ${team} wins.`;
    case 'timeout':
      return msg`Time ran out on the other board. ${team} wins.`;
    case 'resign':
      return msg`The other board resigned. ${team} wins.`;
    case 'abandoned':
      return msg`A player left the other board. ${team} wins.`;
  }
}
