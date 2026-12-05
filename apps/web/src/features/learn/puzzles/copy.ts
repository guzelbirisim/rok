import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { PuzzleView } from '@rok/shared';
import type { PuzzlePlayState } from './usePuzzlePlayer';

/** The line under the puzzle's title. */
export function statusText(state: PuzzlePlayState, hinted: boolean, delta: number | null): MessageDescriptor {
  const change = delta ? (delta > 0 ? `+${delta}` : String(delta)) : '';
  switch (state) {
    case 'setup':
      return msg`Watch their move first.`;
    case 'solving':
      return hinted ? msg`The ringed piece is the one to move.` : msg`Your move. Take your time.`;
    case 'solved':
      if (hinted) return change ? msg`Solved with a hint. Half points. Level ${change}.` : msg`Solved with a hint. Half points.`;
      return change ? msg`Solved! Nice one. Level ${change}.` : msg`Solved! Nice one.`;
    case 'failed':
      return change ? msg`Not this time. Watch the solution. Level ${change}.` : msg`Not this time. Watch the solution.`;
  }
}

const DAY = 86_400_000;

/**
 * "You missed a fork like this against mira on Tuesday. This puzzle is from that game." Dates are written in
 * `locale`; the theme picks the whole sentence, since the word's form changes with the language.
 */
export function fromGameText(puzzle: Pick<PuzzleView, 'themes' | 'fromGame'>, now: number, locale: string): MessageDescriptor | null {
  if (!puzzle.fromGame) return null;
  const { opponent, playedAt } = puzzle.fromGame;
  const played = new Date(playedAt);
  const ageDays = (now - playedAt) / DAY;
  const today = ageDays < 1 && new Date(now).getDate() === played.getDate();
  const day =
    ageDays < 7
      ? new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(played)
      : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(played);
  const theme = puzzle.themes[0];
  if (today) {
    if (theme === 'fork') return msg`You missed a fork like this against ${opponent} today. This puzzle is from that game.`;
    if (theme === 'pin') return msg`You missed a pin like this against ${opponent} today. This puzzle is from that game.`;
    if (theme === 'backRankMate')
      return msg`You missed a back-rank mate like this against ${opponent} today. This puzzle is from that game.`;
    return msg`You missed a winning move like this against ${opponent} today. This puzzle is from that game.`;
  }
  if (theme === 'fork') return msg`You missed a fork like this against ${opponent} on ${day}. This puzzle is from that game.`;
  if (theme === 'pin') return msg`You missed a pin like this against ${opponent} on ${day}. This puzzle is from that game.`;
  if (theme === 'backRankMate')
    return msg`You missed a back-rank mate like this against ${opponent} on ${day}. This puzzle is from that game.`;
  return msg`You missed a winning move like this against ${opponent} on ${day}. This puzzle is from that game.`;
}
