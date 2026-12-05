import type { FourEndReason, FourOutcomeView, FourOutReason, FourPiece } from '@rok/shared';
import type { FourEndMark } from '@/boards/FourPlayerBoard';

/** How the losing army fell, as its corner badge says it ("Mated"), for the reasons that end a game. */
export const FALL_OF: Partial<Record<FourEndReason, FourOutReason>> = {
  checkmate: 'checkmated',
  stalemate: 'stalemated',
  'king-captured': 'king-captured',
  resign: 'resigned',
  timeout: 'timeout',
  abandoned: 'abandoned',
};

/**
 * The finished game marked on the board: the king whose fall ended it glows red (where it was taken, when it
 * was taken), the winners' kings gold. Draws mark nothing, like the 8x8 board.
 */
export function endMarksOf(pieces: readonly FourPiece[], outcome: FourOutcomeView | null, lastMove: { to: string } | null): FourEndMark[] {
  if (!outcome || outcome.draw) return [];
  const marks: FourEndMark[] = [];
  const king = (army: string) => pieces.find((p) => p.type === 'k' && p.army === army)?.square;
  if (outcome.loser) {
    const square = outcome.reason === 'king-captured' ? lastMove?.to : king(outcome.loser);
    if (square) marks.push({ square, tone: 'loss' });
  }
  for (const army of outcome.winners) {
    const square = king(army);
    if (square && !marks.some((m) => m.square === square)) marks.push({ square, tone: 'win' });
  }
  return marks;
}
