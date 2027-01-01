import { useLingui } from '@lingui/react/macro';
import { ratingTier } from '@rok/rules';
import type { RatingValue } from '@rok/shared';
import { ShieldIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TIER_LOOK } from './ratingText';

/** A settled rating's tier: a shield in its color and the name. Nothing while the rating is still settling. */
export function TierBadge({ rating, iconOnly = false, className }: { rating: RatingValue; iconOnly?: boolean; className?: string }) {
  const { t } = useLingui();
  if (rating.provisional) return null;
  const look = TIER_LOOK[ratingTier(rating.rating)];
  const name = t(look.name);
  return (
    <span
      title={name}
      className={cn('arcade-label inline-flex shrink-0 items-center gap-1 text-xs', className)}
      style={{ color: look.color }}
    >
      <ShieldIcon aria-hidden className="size-4 fill-current/30" strokeWidth={2.6} />
      <span className={cn(iconOnly && 'sr-only')}>{name}</span>
    </span>
  );
}
