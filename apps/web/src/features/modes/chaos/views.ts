import type { ModeViewSet } from '../types';
import { ChaosDuelCompact, ChaosDuelGame } from './ChaosDuelGame';
import { ChaosSetup } from './ChaosSetup';

/** Loaded on demand by the registry, so the app shell never pulls in the Chaos engine. */
export const views: ModeViewSet<'chaos'> = {
  SetupForm: ChaosSetup,
  GameView: ChaosDuelGame,
  CompactView: ChaosDuelCompact,
};
