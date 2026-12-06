import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { type Classification, type MoveReview, otherSide, type Side, THRESHOLDS, uciToMove } from '@rok/rules';
import { Chess } from 'chess.js';

/** Side that plays move `index` of a game whose first move belongs to `firstMover`. */
export function sideOfMove(index: number, firstMover: Side): Side {
  return index % 2 === 0 ? firstMover : otherSide(firstMover);
}

/** Full-move number of move `index` (31 for both "31. Re6" and "31... Kg7"). */
export function moveNumber(index: number, firstMover: Side, firstMoveNumber: number): number {
  return firstMoveNumber + Math.floor((index + (firstMover === 'black' ? 1 : 0)) / 2);
}

/** "31. Re6" for White, "31... Re6" for Black. */
export function moveLabel(index: number, firstMover: Side, firstMoveNumber: number, san: string): string {
  const dots = sideOfMove(index, firstMover) === 'white' ? '.' : '...';
  return `${moveNumber(index, firstMover, firstMoveNumber)}${dots} ${san}`;
}

/**
 * Full moves per band of the timeline, when `fits` tiles fit across: as few bands as the game needs,
 * split evenly so the last band isn't a stub of two tiles under wide ones.
 */
export function timelineBand(columns: number, fits: number): number {
  return Math.ceil(columns / Math.ceil(columns / Math.max(1, fits)));
}

export function isError(c: Classification): boolean {
  return c === 'inaccuracy' || c === 'mistake' || c === 'blunder';
}

/** Highlights worth jumping to: errors plus brilliant and great moves. */
export function isKeyMoment(c: Classification): boolean {
  return isError(c) || c === 'brilliant' || c === 'great';
}

export interface LineMove {
  uci: string;
  san: string;
  /** "31.Re8+" for White and for a line's first move ("31...Kg7"), plain SAN for Black after that. */
  label: string;
}

/** A line of UCI moves from `fen` as SAN chips; stops at the first move that isn't legal there. */
export function lineMoves(fen: string, ucis: readonly string[]): LineMove[] {
  const chess = new Chess(fen);
  const out: LineMove[] = [];
  for (const uci of ucis) {
    const number = chess.moveNumber();
    const white = chess.turn() === 'w';
    let san: string;
    try {
      san = chess.move(uciToMove(uci)).san;
    } catch {
      break;
    }
    const label = white ? `${number}.${san}` : out.length === 0 ? `${number}...${san}` : san;
    out.push({ uci, san, label });
  }
  return out;
}
export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

/** Letter for an accuracy, the same bands for every phase. */
export function gradeFor(accuracy: number): Grade {
  if (accuracy >= 85) return 'A';
  if (accuracy >= 75) return 'B';
  if (accuracy >= 65) return 'C';
  if (accuracy >= 50) return 'D';
  return 'F';
}

export type Phase = 'opening' | 'middle' | 'ending';
export const PHASES: readonly Phase[] = ['opening', 'middle', 'ending'];

/**
 * A grade per third of the game (by move count) from `side`'s average accuracy in it;
 * null for a third with no analyzed move of theirs.
 */
export function phaseGrades(reviews: readonly (MoveReview | null)[], side: Side): Record<Phase, Grade | null> {
  const total = reviews.length;
  const sums: Record<Phase, { sum: number; n: number }> = {
    opening: { sum: 0, n: 0 },
    middle: { sum: 0, n: 0 },
    ending: { sum: 0, n: 0 },
  };
  for (const r of reviews) {
    if (!r || r.color !== side) continue;
    const phase = PHASES[Math.min(2, Math.floor((r.index * 3) / total))]!;
    sums[phase].sum += r.accuracy;
    sums[phase].n++;
  }
  const grade = (p: Phase) => (sums[p].n ? gradeFor(sums[p].sum / sums[p].n) : null);
  return { opening: grade('opening'), middle: grade('middle'), ending: grade('ending') };
}

/** How many inaccuracies, mistakes and blunders `side` made. */
export function errorCounts(reviews: readonly (MoveReview | null)[], side: Side): Record<'blunder' | 'mistake' | 'inaccuracy', number> {
  const counts = { blunder: 0, mistake: 0, inaccuracy: 0 };
  for (const r of reviews) {
    if (r && r.color === side && isError(r.classification)) counts[r.classification as keyof typeof counts]++;
  }
  return counts;
}

/** `side`'s costliest error (the turning point of the report), or null for a clean game. */
export function turningPoint(reviews: readonly (MoveReview | null)[], side: Side): MoveReview | null {
  let worst: MoveReview | null = null;
  for (const r of reviews) {
    if (r && r.color === side && isError(r.classification) && (!worst || r.drop > worst.drop)) worst = r;
  }
  return worst;
}

/** Position index after the next error by `side` past `ply`, or null when there is none. */
export function nextErrorPly(reviews: readonly (MoveReview | null)[], side: Side, ply: number): number | null {
  const next = reviews.find((r) => r !== null && r.color === side && isError(r.classification) && r.index + 1 > ply);
  return next ? next.index + 1 : null;
}

export const MAX_RETRIES = 5;

/** The moves worth retrying: `side`'s mistakes and blunders, the costliest few, in game order. */
export function retryTargets(reviews: readonly (MoveReview | null)[], side: Side, max = MAX_RETRIES): MoveReview[] {
  const errors = reviews.filter(
    (r): r is MoveReview => r !== null && r.color === side && (r.classification === 'mistake' || r.classification === 'blunder'),
  );
  return [...errors]
    .sort((a, b) => b.drop - a.drop)
    .slice(0, max)
    .sort((a, b) => a.index - b.index);
}

export type TryVerdict = 'pass' | 'fail' | 'check';

/**
 * Grades a retry from what the review already knows: the engine's best move passes and the game
 * move fails at once; anything else needs one engine check (`drop` is the mover's win% lost by it)
 * and passes when it loses less than an inaccuracy would.
 */
export function gradeTry(uci: string, known: { best: string | null; played: string }, drop?: number): TryVerdict {
  if (uci === known.best) return 'pass';
  if (uci === known.played) return 'fail';
  if (drop === undefined) return 'check';
  return drop < THRESHOLDS.inaccuracy ? 'pass' : 'fail';
}

export const TRIES = 3;

export type RetryOutcome =
  | { index: number; kind: 'fixed'; tries: number; uci: string }
  | { index: number; kind: 'shown' }
  | { index: number; kind: 'skipped' };

/** Stars for a retry round: 3 when every position was fixed, 2 for half or more, 1 for at least one. */
export function retryStars(outcomes: readonly RetryOutcome[]): number {
  const fixed = outcomes.filter((o) => o.kind === 'fixed').length;
  if (fixed === 0) return 0;
  if (fixed === outcomes.length) return 3;
  return fixed * 2 >= outcomes.length ? 2 : 1;
}

export function outcomeText(outcome: RetryOutcome): MessageDescriptor {
  if (outcome.kind === 'shown') return msg`Shown`;
  if (outcome.kind === 'skipped') return msg`Skipped`;
  return msg`${plural(outcome.tries, { 1: 'Fixed on the first try', 2: 'Fixed on the second try', 3: 'Fixed on the third try', other: 'Fixed on the last try' })}`;
}
