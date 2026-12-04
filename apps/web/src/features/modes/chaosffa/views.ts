import type { ModeViewSet } from '../types';
import { ChaosFfaCompact, ChaosFfaGame } from './ChaosFfaGame';
import { ChaosFfaSetup } from './ChaosFfaSetup';

/** Loaded on demand by the registry, so the app shell never pulls in the Chaos engine. */
export const views: ModeViewSet<'chaosffa'> = {
  SetupForm: ChaosFfaSetup,
  GameView: ChaosFfaGame,
  CompactView: ChaosFfaCompact,
};
