import type { ModeViewSet } from '../types';
import { StandardCompact, StandardGame } from './StandardGame';
import { StandardSetup } from './StandardSetup';

/** Loaded on demand by the registry, so the app shell never pulls in this mode's board code. */
export const views: ModeViewSet<'standard'> = {
  SetupForm: StandardSetup,
  GameView: StandardGame,
  CompactView: StandardCompact,
};
