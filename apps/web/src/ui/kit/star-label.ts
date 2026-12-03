/** Most stars a quest can give. */
export const MAX_STARS = 3;

/** Screen-reader text for a star rating, e.g. "2 of 3 stars". */
export function starsLabel(stars: number, max = MAX_STARS): string {
  const n = Math.max(0, Math.min(max, Math.round(stars)));
  return `${n} of ${max} ${max === 1 ? 'star' : 'stars'}`;
}
