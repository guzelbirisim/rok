import { useLingui } from '@lingui/react/macro';
import { type MoveInput, moveToUci, replayMoves } from '@rok/rules';
import type { LibraryPuzzle, PuzzleOutcome } from '@rok/shared';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { gradeAnswer, hintSquare, puzzlePrompt, solverSide } from './puzzle';

export type PuzzlePlayState = 'setup' | 'solving' | 'solved' | 'failed';

interface Play {
  id: string | null;
  /** Moves on the board, the opponent's setup move first. */
  played: string[];
  state: PuzzlePlayState;
  hinted: boolean;
  /** The wrong move, shown for a moment before the solution plays. */
  wrong: string | null;
}

const fresh = (puzzle: LibraryPuzzle | null): Play => ({ id: puzzle?.id ?? null, played: [], state: 'setup', hinted: false, wrong: null });

const SETUP_MS = 700;
const REPLY_MS = 450;
const WRONG_MS = 900;
const SOLUTION_MS = 750;

export interface PuzzlePlayer {
  /** The board: plays the setup move, takes the answer, and shows the solution after a wrong move. */
  board: ReactNode;
  /** "White to move. Win something." */
  prompt: string;
  state: PuzzlePlayState;
  /** Rings the piece to move. Solving after a hint scores 'hint'. */
  hint(): void;
  hinted: boolean;
  outcome: PuzzleOutcome | null;
}

/**
 * One puzzle on a board (canvas 03), reusable by checkpoints and opening traps. Never calls the server:
 * the caller records `outcome` (also passed to `onDone` once).
 */
export function usePuzzlePlayer(
  puzzle: LibraryPuzzle | null,
  options: { onDone?: (outcome: PuzzleOutcome) => void; reserve?: number } = {},
): PuzzlePlayer {
  const { i18n } = useLingui();
  const [play, setPlay] = useState<Play>(() => fresh(puzzle));
  // A new puzzle starts over (state reset during render, so no frame shows the old position).
  const current = play.id === (puzzle?.id ?? null) ? play : fresh(puzzle);
  if (current !== play) setPlay(current);
  const { played, state, wrong } = current;
  const outcome: PuzzleOutcome | null = state === 'solved' ? (current.hinted ? 'hint' : 'solved') : state === 'failed' ? 'failed' : null;

  const update = (id: string, f: (p: Play) => Play) => setPlay((p) => (p.id === id ? f(p) : p));

  // The opponent's setup move, then the opponent's replies, then the solution after a mistake.
  useEffect(() => {
    if (!puzzle) return;
    const id = puzzle.id;
    let ms: number | null = null;
    let next: (p: Play) => Play = (p) => p;
    if (state === 'setup') {
      ms = SETUP_MS;
      next = (p) => ({ ...p, played: [puzzle.moves[0]!], state: 'solving' });
    } else if (state === 'solving' && played.length % 2 === 0 && played.length < puzzle.moves.length) {
      ms = REPLY_MS;
      next = (p) => ({ ...p, played: [...p.played, puzzle.moves[p.played.length]!] });
    } else if (state === 'failed' && wrong) {
      ms = WRONG_MS;
      next = (p) => ({ ...p, played: p.played.slice(0, -1), wrong: null });
    } else if (state === 'failed' && played.length < puzzle.moves.length) {
      ms = SOLUTION_MS;
      next = (p) => ({ ...p, played: [...p.played, puzzle.moves[p.played.length]!] });
    }
    if (ms === null) return;
    const timer = window.setTimeout(() => setPlay((p) => (p.id === id ? next(p) : p)), ms);
    return () => clearTimeout(timer);
  }, [puzzle, state, played.length, wrong]);

  const onDone = useRef(options.onDone);
  onDone.current = options.onDone;
  const reported = useRef<string | null>(null);
  useEffect(() => {
    if (!outcome || !puzzle || reported.current === puzzle.id) return;
    reported.current = puzzle.id;
    onDone.current?.(outcome);
  }, [outcome, puzzle]);

  const { fen, lastMove } = useMemo(() => {
    if (!puzzle) return { fen: '8/8/8/8/8/8/8/8 w - - 0 1', lastMove: null };
    const { chess } = replayMoves(puzzle.fen, played);
    const last = played[played.length - 1];
    return { fen: chess.fen(), lastMove: last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null };
  }, [puzzle, played]);

  const side = puzzle ? solverSide(puzzle) : 'white';
  const myTurn = state === 'solving' && played.length % 2 === 1;

  function onMove(move: MoveInput): boolean {
    if (!puzzle || !myTurn) return false;
    const uci = moveToUci(move);
    const verdict = gradeAnswer(puzzle, played, uci);
    update(puzzle.id, (p) => ({
      ...p,
      played: [...p.played, uci],
      state: verdict === 'wrong' ? 'failed' : verdict === 'solved' ? 'solved' : 'solving',
      wrong: verdict === 'wrong' ? uci : null,
    }));
    return true;
  }

  const hintAt = current.hinted && state === 'solving' && puzzle ? hintSquare(puzzle, played) : null;
  const last = played[played.length - 1];
  const marks = {
    circles: hintAt ? [hintAt] : [],
    good: state === 'solved' && last ? [last.slice(2, 4)] : [],
    bad: wrong ? [wrong.slice(2, 4)] : [],
  };

  return {
    board: (
      <Board8
        fen={fen}
        orientation={side}
        movable={myTurn ? side : null}
        onMove={onMove}
        lastMove={lastMove}
        marks={marks}
        reserve={options.reserve}
      />
    ),
    prompt: puzzle ? i18n._(puzzlePrompt(puzzle)) : '',
    state,
    hint: () => puzzle && update(puzzle.id, (p) => ({ ...p, hinted: true })),
    hinted: current.hinted,
    outcome,
  };
}
