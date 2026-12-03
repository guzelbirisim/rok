import type { ModeViewSet } from '../types';
import { BughouseCompact, BughouseGame } from './BughouseGame';
import { BughouseSetup } from './BughouseSetup';

/** Loaded on demand by the registry, so the app shell never pulls in this mode's board code. */
export const views: ModeViewSet<'bughouse'> = {
  SetupForm: BughouseSetup,
  GameView: BughouseGame,
  CompactView: BughouseCompact,
};
