/** The estimated rating's ruler runs from 100 to 2300: every computer level up to Master fits. */
const RULER_MIN = 100;
const RULER_MAX = 2300;

/** Where a rating sits on the ruler, 0-100 (%), clamped to its ends. */
export function rulerPct(rating: number): number {
  return Math.max(0, Math.min(100, ((rating - RULER_MIN) / (RULER_MAX - RULER_MIN)) * 100));
}

/** Changes this small read as "steady": they are well inside the range's own uncertainty. */
export function trendKind(delta: number): 'up' | 'down' | 'steady' {
  return delta > 20 ? 'up' : delta < -20 ? 'down' : 'steady';
}
