import type { MatchTime, RatingPool, RatingValue, SearchView } from '@rok/shared';

// Type-only imports: the search bar is in the app shell, which stays free of @rok/shared at runtime.

/** The clocks on offer with the speed whose rating they use. */
export const SEARCH_TIMES: readonly { id: MatchTime; pool: RatingPool }[] = [
  { id: '3+2', pool: 'blitz' },
  { id: '5+0', pool: 'blitz' },
  { id: '10+0', pool: 'rapid' },
];

/** From here the quiet note offers a game against the computer meanwhile (MATCH_COMPUTER_AFTER_MS). */
export const COMPUTER_AFTER_MS = 30_000;

/** "0:07", "12:30". */
export function waitText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** The opponents' ratings a search accepts right now, or null for anyone. */
export function searchRange(
  search: Pick<SearchView, 'range'>,
  mine: Pick<RatingValue, 'rating'> | null,
): { low: number; high: number } | null {
  if (search.range === null || !mine) return null;
  return { low: Math.max(100, mine.rating - search.range), high: mine.rating + search.range };
}

/**
 * Why the offer went away, when it did without a game: 'missed' (you never answered), 'again' (the other didn't,
 * and the search goes on). `before` and `after` are two hub searches in a row.
 */
export function offerEnding(before: SearchView | null, after: SearchView | null, playing: boolean): 'missed' | 'again' | null {
  const gone = before?.offer && before.offer.id !== after?.offer?.id;
  if (!gone || playing) return null;
  return after ? 'again' : 'missed';
}
