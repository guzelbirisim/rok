import type { ModeViewSet } from '../types';
import { HandBrainCompact, HandBrainGame } from './HandBrainGame';
import { HandBrainSetup } from './HandBrainSetup';

/** Loaded on demand by the registry, so the app shell never pulls in this mode's board code. */
export const views: ModeViewSet<'handbrain'> = {
  SetupForm: HandBrainSetup,
  GameView: HandBrainGame,
  CompactView: HandBrainCompact,
};
