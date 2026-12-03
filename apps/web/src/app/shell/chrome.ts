import { useEffect } from 'react';
import { create } from 'zustand';

const useChromeStore = create<{ games: number }>()(() => ({ games: 0 }));

/** Hides the phone tab bar while the calling screen is mounted (a game that isn't its own route, like the quest). */
export function useGameScreen(active = true): void {
  useEffect(() => {
    if (!active) return;
    useChromeStore.setState((s) => ({ games: s.games + 1 }));
    return () => useChromeStore.setState((s) => ({ games: s.games - 1 }));
  }, [active]);
}

export function useGameScreenActive(): boolean {
  return useChromeStore((s) => s.games > 0);
}
