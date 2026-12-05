import { useVariant } from '@/features/experiments/useVariant';
import { type ClockPosition, useSettings } from '@/stores/settings';

export type { ClockPosition };

/**
 * Where the clocks go for players who never picked a Clock position in Settings: the room's variant
 * of the `clockPosition` experiment (`board` outside rooms), so everyone in an Activity sees the same.
 */
export function useDefaultClockPosition(): ClockPosition {
  return useVariant('clockPosition');
}

/** The Clock position setting, or the default while it's on Auto. */
export function useClockPosition(): ClockPosition {
  const chosen = useSettings((s) => s.clockPosition);
  const fallback = useDefaultClockPosition();
  return chosen ?? fallback;
}
