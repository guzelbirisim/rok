import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { RATING_TIERS, type RatingTier } from '@rok/rules';
import type { RatingValue } from '@rok/shared';

/** "1240", or "812?" while it's still settling. */
export function ratingText({ rating, provisional }: RatingValue): string {
  return provisional ? `${rating}?` : String(rating);
}

/** A tier's name and the color of its badge. */
export const TIER_LOOK: Record<RatingTier, { name: MessageDescriptor; color: string }> = {
  wood: { name: msg({ message: 'Wood', context: 'rating tier' }), color: '#c9925e' },
  bronze: { name: msg({ message: 'Bronze', context: 'rating tier' }), color: '#f0945a' },
  silver: { name: msg({ message: 'Silver', context: 'rating tier' }), color: '#d3dbea' },
  gold: { name: msg({ message: 'Gold', context: 'rating tier' }), color: 'var(--star)' },
  platinum: { name: msg({ message: 'Platinum', context: 'rating tier' }), color: 'var(--candy-mint)' },
  diamond: { name: msg({ message: 'Diamond', context: 'rating tier' }), color: 'var(--accent)' },
  master: { name: msg({ message: 'Master', context: 'rating tier' }), color: 'var(--pink)' },
};

/** The tier after this rating's own and how far along the way to it is, 0 to 1; null at the top. */
export function nextTier(rating: number): { tier: RatingTier; from: number; progress: number } | null {
  const at = RATING_TIERS.findLastIndex((t) => rating >= t.from);
  const next = RATING_TIERS[at + 1];
  if (!next) return null;
  const { from } = RATING_TIERS[Math.max(0, at)]!;
  return { tier: next.id, from: next.from, progress: (rating - from) / (next.from - from) };
}

/** "+12", "−8" or "±0" from one shown rating to the next. */
export function changeText(before: number, after: number): string {
  const delta = after - before;
  return delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '±0';
}
