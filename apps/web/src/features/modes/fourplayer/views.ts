import type { ModeViewSet } from '../types';
import { FourPlayerCompact, FourPlayerGame } from './FourPlayerGame';
import { FourPlayerSetup } from './FourPlayerSetup';

/** Loaded on demand by the registry, so the app shell never pulls in this mode's board code. */
export const views: ModeViewSet<'fourplayer'> = {
  SetupForm: FourPlayerSetup,
  GameView: FourPlayerGame,
  CompactView: FourPlayerCompact,
};
