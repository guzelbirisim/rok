export type Phase = 'opening' | 'middle' | 'ending';
export const PHASES: readonly Phase[] = ['opening', 'middle', 'ending'];

/** Pieces (no pawns or kings) left on the board, both sides together, when each phase starts at the latest. */
const MIDDLE_PIECES = 10;
const ENDING_PIECES = 6;
/** A back rank with fewer of its own pieces than this means that side has developed. */
const HOME_PIECES = 4;

function phaseAt(fen: string): Phase {
  const board = fen.slice(0, fen.indexOf(' '));
  const pieces = board.match(/[nbrq]/gi)?.length ?? 0;
  if (pieces <= ENDING_PIECES) return 'ending';
  const ranks = board.split('/');
  const developed = (ranks[0]?.match(/[nbrqk]/g)?.length ?? 0) < HOME_PIECES || (ranks[7]?.match(/[NBRQK]/g)?.length ?? 0) < HOME_PIECES;
  return pieces <= MIDDLE_PIECES || developed ? 'middle' : 'opening';
}

/**
 * The phase of every position of a game, from the pieces left and how far the sides have developed (after
 * Lichess's divider). A game never goes back to an earlier phase, but may skip one.
 */
export function gamePhases(fens: readonly string[]): Phase[] {
  let reached = 0;
  return fens.map((fen) => {
    reached = Math.max(reached, PHASES.indexOf(phaseAt(fen)));
    return PHASES[reached]!;
  });
}
