import {
  detectMotifs,
  type Motif,
  type MoveReview,
  type PositionEval,
  replayMoves,
  reviewMoves,
  type Side,
  summarize,
  THRESHOLDS,
} from '@rok/rules';
import type { GameResult, OpeningCourseId, Termination, TimeControl } from '@rok/shared';
import { Chess, type PieceSymbol } from 'chess.js';

/** Bump when the review logic changes; older reviews are redone on the next visit. */
export const REVIEW_VERSION = 1;

/** The tactics weak spots track. */
export const TACTICS = ['fork', 'pin', 'back-rank'] as const;
export type Tactic = (typeof TACTICS)[number];

export interface TacticCount {
  found: number;
  missed: number;
  allowed: number;
}
export type ReviewMotifs = Record<Tactic, TacticCount>;

export type EndgameKind = 'pawn' | 'rook' | 'minor' | 'queen' | 'mixed';

export interface ReviewPhases {
  /** Own moves in endgames: summed accuracy and count, and win% lost per kind of endgame (errors only). */
  endgame: { accuracySum: number; moves: number; loss: Partial<Record<EndgameKind, number>> };
  /** First 10 own moves. */
  opening: { accuracy: number | null; name: string | null; course: OpeningCourseId | null };
  clock: { timed: boolean; flagged: boolean; fastErrors: number };
  /** The bot level the player beat in this game, if they did. */
  botBeaten: number | null;
  /** The player's color, for picking a default course. */
  color: Side;
}

/** A tactic the player's best move had and they didn't play. */
export interface MissedChance {
  /** Index of the player's move in the game. */
  index: number;
  motif: Tactic;
  /** Win% the played move lost. */
  drop: number;
}

export interface ReviewInput {
  initialFen: string;
  moves: readonly string[];
  /** One per position: before every move and after the last. */
  evals: readonly PositionEval[];
  color: Side;
  moveTimes: readonly number[] | null;
  timeControl: TimeControl | null;
  result: GameResult | null;
  termination: Termination;
  /** The bot's level when the opponent was the computer. */
  botLevel: number | null;
  opening: { name: string; course: OpeningCourseId | null } | null;
}

export interface GameReview {
  quality: number | null;
  motifs: ReviewMotifs;
  phases: ReviewPhases;
  missed: MissedChance[];
}

/** Each side at most this many points of non-pawn material: an endgame (spec, Weak spots). */
const ENDGAME_MATERIAL = 13;
const OPENING_MOVES = 10;
/** Within this much win% of the best move counts as finding it. */
const FOUND_DROP = 2;
/** A chance counts when the best move is worth this much more than the played one. */
const CHANCE_DROP = 10;
const FAST_MS = 3000;
const TIME_LEFT_MS = 60_000;

const VALUES: Record<PieceSymbol, number> = { p: 0, n: 3, b: 3, r: 5, q: 9, k: 0 };

const asTactic = (m: Motif): Tactic | null => (m === 'fork' || m === 'pin' || m === 'back-rank' ? m : null);

function tacticsOf(fen: string, uci: string | null): Set<Tactic> {
  if (!uci) return new Set();
  try {
    return new Set(detectMotifs(fen, uci).flatMap((h) => asTactic(h.motif) ?? []));
  } catch {
    return new Set();
  }
}

/** Non-pawn material per side and the endgame kind, or null when it isn't an endgame yet. */
export function endgameKind(fen: string): EndgameKind | null {
  const board = new Chess(fen, { skipValidation: true }).board().flat();
  const material = { w: 0, b: 0 };
  const types = new Set<PieceSymbol>();
  for (const sq of board) {
    if (!sq || sq.type === 'k' || sq.type === 'p') continue;
    material[sq.color] += VALUES[sq.type];
    types.add(sq.type === 'b' ? 'n' : sq.type);
  }
  if (material.w > ENDGAME_MATERIAL || material.b > ENDGAME_MATERIAL) return null;
  if (types.size === 0) return 'pawn';
  if (types.size > 1) return 'mixed';
  return types.has('r') ? 'rook' : types.has('q') ? 'queen' : 'minor';
}

const isError = (r: MoveReview | null) => r !== null && r.drop >= THRESHOLDS.inaccuracy;
const isMistake = (r: MoveReview | null) => r !== null && (r.classification === 'mistake' || r.classification === 'blunder');

/**
 * One player's review of one game (spec, Weak spots and plan): tactic chances found, missed and allowed,
 * endgame and opening accuracy, and clock use. Pure: the engine's evals come in.
 */
export function reviewGame(input: ReviewInput): GameReview {
  const { initialFen, moves, evals, color } = input;
  const { steps } = replayMoves(initialFen, moves);
  const fens = [initialFen, ...steps.map((s) => s.fen)];
  const firstMover: Side = initialFen.split(' ')[1] === 'b' ? 'black' : 'white';
  const reviews = reviewMoves(moves, firstMover, evals, { fens });

  const motifs: ReviewMotifs = {
    fork: { found: 0, missed: 0, allowed: 0 },
    pin: { found: 0, missed: 0, allowed: 0 },
    'back-rank': { found: 0, missed: 0, allowed: 0 },
  };
  const missed: MissedChance[] = [];
  const endgame: ReviewPhases['endgame'] = { accuracySum: 0, moves: 0, loss: {} };
  const opening: number[] = [];
  let fastErrors = 0;
  const tc = input.timeControl;
  let clockLeft = tc?.initialMs ?? 0;
  const timed = tc !== null && input.moveTimes !== null && input.moveTimes.length === moves.length;

  reviews.forEach((review, i) => {
    if (!review || review.color !== color) return;
    const fen = fens[i]!;
    const best = evals[i]?.best ?? null;
    const bestTactics = tacticsOf(fen, best);
    const playedTactics = review.drop <= FOUND_DROP ? tacticsOf(fen, review.uci) : new Set<Tactic>();
    for (const t of TACTICS) {
      if (review.drop <= FOUND_DROP && (bestTactics.has(t) || playedTactics.has(t))) motifs[t].found++;
      else if (review.drop >= CHANCE_DROP && bestTactics.has(t)) {
        motifs[t].missed++;
        missed.push({ index: i, motif: t, drop: review.drop });
      }
    }
    if (isMistake(review)) for (const t of tacticsOf(fens[i + 1]!, evals[i + 1]?.best ?? null)) motifs[t].allowed++;

    const kind = endgameKind(fen);
    if (kind) {
      endgame.accuracySum += review.accuracy;
      endgame.moves++;
      if (isError(review)) endgame.loss[kind] = (endgame.loss[kind] ?? 0) + review.drop;
    }
    if (opening.length < OPENING_MOVES) opening.push(review.accuracy);

    if (timed) {
      const ms = input.moveTimes![i]!;
      if (isMistake(review) && ms < FAST_MS && clockLeft > TIME_LEFT_MS) fastErrors++;
      clockLeft += tc.incrementMs - ms;
    }
  });

  const won = input.result === (color === 'white' ? '1-0' : '0-1');
  const lost = input.result === (color === 'white' ? '0-1' : '1-0');
  return {
    quality: summarize(reviews, color).accuracy,
    motifs,
    missed,
    phases: {
      endgame,
      opening: {
        accuracy: opening.length > 0 ? opening.reduce((a, b) => a + b, 0) / opening.length : null,
        name: input.opening?.name ?? null,
        course: input.opening?.course ?? null,
      },
      clock: { timed, flagged: timed && lost && input.termination === 'timeout', fastErrors },
      botBeaten: won ? input.botLevel : null,
      color,
    },
  };
}
