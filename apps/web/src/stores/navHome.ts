import { useEffect } from 'react';
import { create } from 'zustand';

/** A main tab that owns game modes: `ModeInfo.home`. */
export type NavHome = 'play' | 'chaos';

/**
 * The tab the screen on view belongs to when its path can't say: a live game belongs to its mode's
 * home tab (a Chaos duel to Chaos, everything else to Play). Null on every other screen.
 */
export const useNavHome = create<{ home: NavHome | null }>()(() => ({ home: null }));

/** While mounted, the menu lights `home`'s tab. */
export function useClaimNavHome(home: NavHome): void {
  useEffect(() => {
    useNavHome.setState({ home });
    return () => useNavHome.setState({ home: null });
  }, [home]);
}
