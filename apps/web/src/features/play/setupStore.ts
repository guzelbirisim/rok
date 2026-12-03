import type { ModeConfigs, ModeId, ModeSetup } from '@chessdc/shared';
import { create } from 'zustand';
import { modeInfo } from '../modes/registry';

type ConfigMap = { [M in ModeId]?: ModeConfigs[M] };

interface SetupStore {
  /** Last settings picked per mode during this visit. The mode itself lives in the URL (?mode=). */
  configs: ConfigMap;
  setConfig<M extends ModeId>(mode: M, config: ModeConfigs[M]): void;
}

/** Settings for the lobby's "new game" picker. */
export const useSetup = create<SetupStore>()((set) => ({
  configs: {},
  setConfig: (mode, config) => set((s) => ({ configs: { ...s.configs, [mode]: config } })),
}));

export function configFor<M extends ModeId>(configs: ConfigMap, mode: M): ModeConfigs[M] {
  return configs[mode] ?? modeInfo(mode).defaultConfig;
}

/** The pick for `mode` as a setup to send. */
export function currentSetup(mode: ModeId): ModeSetup {
  // configFor returns the config for exactly this mode, so the pair is consistent.
  return { mode, config: configFor(useSetup.getState().configs, mode) } as ModeSetup;
}
