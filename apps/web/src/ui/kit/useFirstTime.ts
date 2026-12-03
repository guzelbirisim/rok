import { useCallback } from 'react';
import { useIsCompact } from '@/stores/layout';
import { useSettings } from '@/stores/settings';

/**
 * First-time behavior for one key (e.g. 'mode:bughouse'). `first` is true until `done()` is called,
 * and only while "Show tips for beginners" is on and not in picture-in-picture.
 * Remembered per device in settings; Settings > Reset tips shows everything again.
 */
export function useFirstTime(key: string): { first: boolean; done(): void } {
  const tipsOn = useSettings((s) => s.beginnerTips);
  const seen = useSettings((s) => s.seenTips.includes(key));
  const markTipSeen = useSettings((s) => s.markTipSeen);
  const compact = useIsCompact();
  const done = useCallback(() => markTipSeen(key), [markTipSeen, key]);
  return { first: tipsOn && !seen && !compact, done };
}
