import type { PuzzleView } from '@rok/shared';
import type { PuzzlePlayState } from './usePuzzlePlayer';

/** The line under the puzzle's title. */
export function statusText(state: PuzzlePlayState, hinted: boolean, delta: number | null): string {
  switch (state) {
    case 'setup':
      return 'Watch their move first.';
    case 'solving':
      return hinted ? 'The ringed piece is the one to move.' : 'Your move. Take your time.';
    case 'solved': {
      const change = delta ? ` Level ${delta > 0 ? `+${delta}` : delta}.` : '';
      return hinted ? `Solved with a hint. Half points.${change}` : `Solved! Nice one.${change}`;
    }
    case 'failed':
      return `Not this time. Watch the solution.${delta ? ` Level ${delta}.` : ''}`;
  }
}

const THEME_WORDS: Record<string, string> = {
  fork: 'a fork',
  pin: 'a pin',
  backRankMate: 'a back-rank mate',
};
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "You missed a fork like this against mira on Tuesday. This puzzle is from that game." */
export function fromGameText(puzzle: Pick<PuzzleView, 'themes' | 'fromGame'>, now: number): string {
  if (!puzzle.fromGame) return '';
  const { opponent, playedAt } = puzzle.fromGame;
  const what = THEME_WORDS[puzzle.themes[0] ?? ''] ?? 'a winning move';
  const day = new Date(playedAt);
  const ageDays = (now - playedAt) / 86_400_000;
  const when =
    ageDays < 1 && new Date(now).getDate() === day.getDate()
      ? 'today'
      : ageDays < 7
        ? `on ${DAYS[day.getDay()]}`
        : `on ${day.getDate()} ${MONTHS[day.getMonth()]}`;
  return `You missed ${what} like this against ${opponent} ${when}. This puzzle is from that game.`;
}
