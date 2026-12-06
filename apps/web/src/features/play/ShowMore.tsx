import { Trans } from '@lingui/react/macro';
import { useState } from 'react';
import { Button } from '@/ui/button';

/** How many of a list to show: `first` at the start, all of it after "Show more". */
export function useShown(first: number) {
  const [all, setAll] = useState(false);
  return { limit: all ? Number.POSITIVE_INFINITY : first, more: () => setAll(true) };
}

/**
 * The foot of a capped list: "Show more" while some of the listed rows are hidden, then "and N more" for the
 * ones the room has but the snapshot doesn't carry (`total` counts them all).
 */
export function ShowMore({ shown, listed, total, onMore }: { shown: number; listed: number; total: number; onMore: () => void }) {
  if (shown < listed) {
    const hidden = Math.max(listed, total) - shown;
    return (
      <Button variant="quiet" size="sm" className="self-center" onClick={onMore}>
        <Trans>Show more ({hidden})</Trans>
      </Button>
    );
  }
  const rest = total - shown;
  if (rest <= 0) return null;
  return (
    <p className="text-center text-xs font-bold text-muted-foreground">
      <Trans>and {rest} more</Trans>
    </p>
  );
}
