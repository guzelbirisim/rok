import type { ModeViewSet } from '../types';
import { SimulCompact, SimulGame } from './SimulGame';
import { SimulSetup } from './SimulSetup';

/** Loaded on demand by the registry, so the app shell never pulls in this mode's board code. */
export const views: ModeViewSet<'simul'> = {
  SetupForm: SimulSetup,
  GameView: SimulGame,
  CompactView: SimulCompact,
};
