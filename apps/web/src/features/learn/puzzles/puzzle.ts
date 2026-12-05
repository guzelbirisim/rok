import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { replayMoves, type Side, uciToMove } from '@rok/rules';
import type { LibraryPuzzle } from '@rok/shared';
import { Chess } from 'chess.js';

/** The solver's color: the side to move after the opponent's setup move. */
export function solverSide(puzzle: Pick<LibraryPuzzle, 'fen'>): Side {
  return puzzle.fen.split(' ')[1] === 'w' ? 'black' : 'white';
}

type Goal = 'mate1' | 'mate2' | 'mate' | 'win';

const GOALS: Record<string, Goal> = {
  mateIn1: 'mate1',
  mateIn2: 'mate2',
  backRankMate: 'mate',
  smotheredMate: 'mate',
};

/** "White to move. Win something." (canvas 03), or the mate goal for mate puzzles. */
export function puzzlePrompt(puzzle: Pick<LibraryPuzzle, 'fen' | 'themes'>): MessageDescriptor {
  const white = solverSide(puzzle) === 'white';
  const goal = puzzle.themes.map((t) => GOALS[t]).find(Boolean) ?? 'win';
  switch (goal) {
    case 'mate1':
      return white ? msg`White to move. Mate in 1.` : msg`Black to move. Mate in 1.`;
    case 'mate2':
      return white ? msg`White to move. Mate in 2.` : msg`Black to move. Mate in 2.`;
    case 'mate':
      return white ? msg`White to move. Find the mate.` : msg`Black to move. Find the mate.`;
    case 'win':
      return white ? msg`White to move. Win something.` : msg`Black to move. Win something.`;
  }
}

export type AnswerVerdict = 'right' | 'wrong' | 'solved';

/**
 * Grades the solver's move after `played` (the moves so far, setup included). The expected move is right;
 * so is any other move that mates, like Lichess. 'solved' when that was the last move or it mates.
 */
export function gradeAnswer(puzzle: Pick<LibraryPuzzle, 'fen' | 'moves'>, played: readonly string[], uci: string): AnswerVerdict {
  const expected = puzzle.moves[played.length];
  const { chess } = replayMoves(puzzle.fen, played);
  const after = new Chess(chess.fen());
  try {
    after.move(uciToMove(uci));
  } catch {
    return 'wrong';
  }
  const mates = after.isCheckmate();
  if (uci !== expected && !mates) return 'wrong';
  return mates || played.length + 1 >= puzzle.moves.length ? 'solved' : 'right';
}

/** Where a hint points: the square of the piece to move next. */
export function hintSquare(puzzle: Pick<LibraryPuzzle, 'moves'>, played: readonly string[]): string | null {
  return puzzle.moves[played.length]?.slice(0, 2) ?? null;
}
