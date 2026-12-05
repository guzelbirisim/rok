import { create } from 'zustand';
import { isDiscord, loadDiscordModule, loadDiscordSdk } from '@/lib/discord';

/** focused: the full Activity view. pip/grid: Discord's small tiles, also used for very short windows. */
export type LayoutMode = 'focused' | 'pip' | 'grid';

// Discord's picture-in-picture window is about 400x225; grid tiles are similar.
const shortWindow = window.matchMedia('(max-height: 340px)');

interface LayoutStore {
  sdkMode: LayoutMode;
  shortWindow: boolean;
}

const useLayoutStore = create<LayoutStore>()(() => ({ sdkMode: 'focused', shortWindow: shortWindow.matches }));

shortWindow.addEventListener('change', (e) => useLayoutStore.setState({ shortWindow: e.matches }));

async function followDiscordLayout(): Promise<void> {
  const [sdk, { Common }] = await Promise.all([loadDiscordSdk(), loadDiscordModule()]);
  const fromSdk = (mode: number): LayoutMode => {
    if (mode === Common.LayoutModeTypeObject.PIP) return 'pip';
    if (mode === Common.LayoutModeTypeObject.GRID) return 'grid';
    return 'focused';
  };
  await sdk.ready();
  await sdk.subscribe('ACTIVITY_LAYOUT_MODE_UPDATE', ({ layout_mode }) => useLayoutStore.setState({ sdkMode: fromSdk(layout_mode) }));
}

if (isDiscord) followDiscordLayout().catch((err: unknown) => console.warn('Layout mode updates unavailable; using window size only', err));

const layoutOf = (s: LayoutStore): LayoutMode => (s.sdkMode === 'focused' && s.shortWindow ? 'pip' : s.sdkMode);

/** Current layout: Discord's reported mode, or 'pip' when the window is very short. */
export function useLayoutMode(): LayoutMode {
  return useLayoutStore(layoutOf);
}

/** The layout outside React, and a listener for changes (telemetry). */
export function currentLayoutMode(): LayoutMode {
  return layoutOf(useLayoutStore.getState());
}

export function onLayoutModeChange(listener: (mode: LayoutMode) => void): () => void {
  return useLayoutStore.subscribe((s, prev) => {
    if (layoutOf(s) !== layoutOf(prev)) listener(layoutOf(s));
  });
}

/** True in picture-in-picture, grid tiles and very short windows: show only the essentials. */
export function useIsCompact(): boolean {
  return useLayoutMode() !== 'focused';
}
