import { useLingui } from '@lingui/react/macro';
import {
  type Explanation,
  explainMove,
  type MoveReview,
  type ReplayStep,
  replayMoves,
  reviewMoves,
  type Side,
  type SideSummary,
  summarize,
  uciToMove,
} from '@rok/rules';
import type { GameRecord, PlayerInfo } from '@rok/shared';
import { Chess } from 'chess.js';
import { useCallback, useMemo } from 'react';
import { playerVisual } from '@/features/games/players';
import { type Opening, useOpening } from '@/lib/openings/openings';
import { useSession } from '@/stores/session';
import { type ExplanationCopy, explanationCopy } from './explainText';
import { moveLabel } from './model';
import { type GameAnalysis, useGameAnalysis } from './useGameAnalysis';

export interface ReviewModel {
  game: GameRecord;
  steps: ReplayStep[];
  /** Position before each move, then the final position (`fens[ply]`). */
  fens: string[];
  firstMover: Side;
  firstMoveNumber: number;
  /** Number of moves; the last position index. */
  last: number;
  analysis: GameAnalysis;
  reviews: (MoveReview | null)[];
  summary: Record<Side, SideSummary>;
  opening: Opening | null;
  /** The side the viewer played, or White when they watched. */
  mySide: Side;
  /** Whether the viewer played in this game at all. */
  isPlayer: boolean;
  names: Record<Side, string>;
  /** "31. Re6" */
  label: (index: number) => string;
  /** Why move `index` cost something, once it and the position after it are analyzed. */
  explain: (index: number) => { explanation: Explanation; copy: ExplanationCopy } | null;
  /** SAN of a UCI move from position `ply`. */
  sanAt: (ply: number, uci: string) => string;
}

function plays(p: PlayerInfo, userId: string | undefined): boolean {
  return userId !== undefined && p.kind === 'user' && p.user.id === userId;
}

export function useReview(game: GameRecord): ReviewModel {
  const { i18n } = useLingui();
  const userId = useSession((s) => s.user?.id);
  const steps = useMemo(() => replayMoves(game.initialFen, game.moves).steps, [game]);
  const fens = useMemo(() => [game.initialFen, ...steps.map((s) => s.fen)], [game, steps]);
  const [, turnField, , , , fullmoveField] = game.initialFen.split(' ');
  const firstMover: Side = turnField === 'b' ? 'black' : 'white';
  const firstMoveNumber = Number(fullmoveField) || 1;

  const opening = useOpening(fens);
  const analysis = useGameAnalysis(game);
  const reviews = useMemo(
    () =>
      reviewMoves(game.moves, firstMover, analysis.evals, {
        fens,
        // Moves up to the deepest named opening position count as theory.
        inBook: (i) => opening !== null && i < opening.ply,
      }),
    [game.moves, firstMover, analysis.evals, fens, opening],
  );
  const summary = useMemo(() => ({ white: summarize(reviews, 'white'), black: summarize(reviews, 'black') }), [reviews]);

  const isPlayer = plays(game.white, userId) || plays(game.black, userId);
  const mySide: Side = plays(game.black, userId) && !plays(game.white, userId) ? 'black' : 'white';
  // biome-ignore lint/correctness/useExhaustiveDependencies: the names follow the page language
  const names = useMemo(() => ({ white: playerVisual(game.white).name, black: playerVisual(game.black).name }), [game, i18n.locale]);

  const label = useCallback(
    (index: number) => moveLabel(index, firstMover, firstMoveNumber, steps[index]?.san ?? ''),
    [firstMover, firstMoveNumber, steps],
  );

  const explain = useCallback(
    (index: number) => {
      const before = analysis.evals[index];
      const after = analysis.evals[index + 1];
      const review = reviews[index];
      if (!before || !after || !review) return null;
      const explanation = explainMove({
        fen: fens[index]!,
        played: game.moves[index]!,
        best: before.best,
        reply: after.best,
        before: before.eval,
        after: after.eval,
      });
      const mine = isPlayer && review.color === mySide;
      const copy = explanationCopy(i18n, explanation, { san: steps[index]!.san, mine, moverName: names[review.color] });
      return { explanation, copy };
    },
    [i18n, analysis.evals, reviews, fens, game.moves, isPlayer, mySide, steps, names],
  );

  const sanAt = useCallback((ply: number, uci: string) => new Chess(fens[ply]).move(uciToMove(uci)).san, [fens]);

  return {
    game,
    steps,
    fens,
    firstMover,
    firstMoveNumber,
    last: steps.length,
    analysis,
    reviews,
    summary,
    opening,
    mySide,
    isPlayer,
    names,
    label,
    explain,
    sanAt,
  };
}
