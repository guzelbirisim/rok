// "What happened just before" for telemetry: the last sound or effect, and the game on screen. In the first load
// (sound and confetti note cues), so it keeps raw numbers and imports only types; the lazy runtime buckets them.
import type { TelemetryCue } from '@rok/shared';
import { useEffect } from 'react';

/** A cue older than this says nothing about what the player does next. */
export const CUE_WINDOW_MS = 60_000;

let lastCue: { cue: TelemetryCue; at: number } | null = null;

/** A sound played or an effect showed now. */
export function noteCue(cue: TelemetryCue): void {
  lastCue = { cue, at: performance.now() };
}

/** The last cue within the window and how long ago it was (ms). */
export function recentCue(now = performance.now()): { cue: TelemetryCue; ago: number } | null {
  if (!lastCue || now - lastCue.at > CUE_WINDOW_MS) return null;
  return { cue: lastCue.cue, ago: now - lastCue.at };
}

/** A game on screen: live (played or watched) or over, its moves so far and when it started (epoch ms). */
export interface GameMoment {
  phase: 'playing' | 'ended';
  plies: number;
  startedAt: number | null;
}

let game: GameMoment | null = null;
/** The game whose screen closed last, and when (performance time): a settings change right after leaving it belongs to it. */
let left: { game: GameMoment; at: number } | null = null;

export function currentGame(): GameMoment | null {
  return game;
}

/** The game on screen, or the one whose screen closed at or after `since` (performance time). */
export function gameSince(since: number): GameMoment | null {
  return game ?? (left && left.at >= since ? left.game : null);
}

/** Keeps the game on this screen known to telemetry while the screen is up; `null` while there's no game yet. */
export function useGameContext(moment: GameMoment | null): void {
  const phase = moment?.phase;
  const plies = moment?.plies;
  const startedAt = moment?.startedAt;
  useEffect(() => {
    game = phase === undefined ? null : { phase, plies: plies ?? 0, startedAt: startedAt ?? null };
  }, [phase, plies, startedAt]);
  useEffect(
    () => () => {
      if (game) left = { game, at: performance.now() };
      game = null;
    },
    [],
  );
}
