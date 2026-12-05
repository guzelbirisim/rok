import type { GameRecord, GameReplay } from '@rok/shared';
import type { ComponentType } from 'react';
import { isModeId, modeInfo } from '@/features/modes/registry';

export type AnyReplayView = ComponentType<{ game: GameRecord; replay: GameReplay | null }>;

/**
 * The replay screen of a stored game's mode, or undefined when it replays as plain chess from its moves
 * (standard games, and old records of removed modes like Vote chess).
 */
export function modeReplayView(mode: string): AnyReplayView | undefined {
  if (!isModeId(mode)) return undefined;
  // A record's replay was written by its own mode's server side, so it matches that mode's ReplayView.
  return modeInfo(mode).ReplayView as AnyReplayView | undefined;
}

/** Whether the engine can review a stored game: plain chess, or a mode whose records stay plain chess (`reviews`). */
export function canReview(mode: string): boolean {
  if (!isModeId(mode)) return true;
  const info = modeInfo(mode);
  return !info.ReplayView || info.reviews === true;
}
