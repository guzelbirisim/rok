import type { ModeViewSet } from '../types';
import { VoteCompact, VoteGame } from './VoteGame';
import { VoteSetup } from './VoteSetup';

/** Loaded on demand by the registry, so the app shell never pulls in this mode's board code. */
export const views: ModeViewSet<'vote'> = {
  SetupForm: VoteSetup,
  GameView: VoteGame,
  CompactView: VoteCompact,
};
