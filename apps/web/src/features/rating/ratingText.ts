import type { RatingValue } from '@rok/shared';

/** "1240", or "812?" while it's still settling. */
export function ratingText({ rating, provisional }: RatingValue): string {
  return provisional ? `${rating}?` : String(rating);
}

/** "+12", "−8" or "±0" from one shown rating to the next. */
export function changeText(before: number, after: number): string {
  const delta = after - before;
  return delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '±0';
}
