import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { type EngineScore, otherSide, sideOf, toWhiteEval, winPercentFor } from '@rok/rules';
import type { CourseStep, PopularMove } from '@rok/shared';

/** Pure helpers for the opening trainer (canvas 06) and the repertoire review. */

export type TrainerMode = 'learn' | 'quiz';

/** The chip row: moves played so far, then the move to find ("3.?"). Long lines keep the last few, after a "…" chip. */
export function moveChips(steps: readonly CourseStep[], ply: number, keep = 8): { key: string; label: string; current: boolean }[] {
  const chips = steps.slice(0, ply).map((s, i) => ({
    key: String(i),
    label: s.number.endsWith('...') && i > 0 ? s.san : `${s.number}${s.san}`,
    current: false,
  }));
  const next = steps[ply];
  if (next) chips.push({ key: 'next', label: `${next.number}?`, current: true });
  if (chips.length <= keep) return chips;
  return [{ key: 'more', label: '…', current: false }, ...chips.slice(chips.length - keep + 1)];
}

/** The next half-move the player makes themselves, from `ply` on; `steps.length` when the course is over. */
export function nextOwnPly(steps: readonly CourseStep[], ply: number): number {
  let at = ply;
  while (at < steps.length && !steps[at]?.own) at++;
  return at;
}

export type CourseVerdict =
  | { kind: 'right' }
  /** A popular move that isn't this course's: fine to play, just not what we're learning. */
  | { kind: 'other'; san: string; name: string | null }
  /** Not a common move here: Stockfish takes a look. */
  | { kind: 'offbook' };

export function judgeCourseMove(step: CourseStep, uci: string): CourseVerdict {
  if (uci === step.uci) return { kind: 'right' };
  const popular = step.popular.find((p) => p.uci === uci);
  return popular ? { kind: 'other', san: popular.san, name: popular.name } : { kind: 'offbook' };
}

/** What the coach says after a move that isn't the course's. */
export function otherMoveText(verdict: Extract<CourseVerdict, { kind: 'other' }>, course: CourseStep): MessageDescriptor {
  const { san, name } = verdict;
  const courseSan = course.san;
  return name
    ? msg`[[${san}]] is a popular choice here too. That leads to the *${name}*. This course plays [[${courseSan}]]. Try it.`
    : msg`[[${san}]] is a popular choice here too. This course plays [[${courseSan}]]. Try it.`;
}

/** Popular moves with the course move first, each with a color for its arrow and list dot. */
export const POPULAR_COLORS = ['var(--primary)', 'var(--candy-yellow)', 'var(--accent)', 'var(--candy-orange)'] as const;
export const ARROW_COLORS = [
  'rgb(184 255 60 / 0.9)',
  'rgb(255 214 64 / 0.85)',
  'rgb(60 224 255 / 0.85)',
  'rgb(255 150 60 / 0.85)',
] as const;

export function popularRows(step: CourseStep): (PopularMove & { course: boolean; color: number })[] {
  const course = step.popular.find((p) => p.uci === step.uci) ?? { uci: step.uci, san: step.san, name: null, share: 0 };
  const rest = step.popular.filter((p) => p.uci !== step.uci);
  return [course, ...rest].slice(0, POPULAR_COLORS.length).map((p, i) => ({ ...p, course: i === 0, color: i }));
}

/** Course quiz stars: 3, minus one per mistake, at least 1 once finished. */
export function quizStars(mistakes: number): number {
  return Math.max(1, 3 - mistakes);
}

/**
 * Win% the move gives away, from the mover's side: `best` is the engine's score in the position (side to
 * move's view), `after` its score after the move (now the opponent's view).
 */
export function moveDrop(fen: string, best: EngineScore, after: EngineScore): number {
  const side = sideOf(fen.split(' ')[1] === 'b' ? 'b' : 'w');
  const before = winPercentFor(toWhiteEval(best, side), side);
  const now = winPercentFor(toWhiteEval(after, otherSide(side)), side);
  return Math.max(0, before - now);
}

/** Spec threshold: losing 8 win% or more is a real mistake. */
export const BAD_DROP = 8;

/** The coach's line about an off-book move, once Stockfish has looked at it. */
export function offBookText(san: string, drop: number, courseSan: string): MessageDescriptor {
  const percent = Math.round(drop);
  if (drop >= BAD_DROP)
    return msg`Stockfish doesn't like [[${san}]] here: it gives away about ${percent}% of your winning chances. This course plays [[${courseSan}]].`;
  return msg`[[${san}]] is playable, Stockfish says. It's just not this course's move. Try [[${courseSan}]].`;
}

/** "Back in 3 days" after a review answer. */
export function backIn(days: number): MessageDescriptor {
  if (days <= 0) return msg`It comes back later today.`;
  return msg`${plural(days, { one: 'It comes back tomorrow.', other: 'It comes back in # days.' })}`;
}
