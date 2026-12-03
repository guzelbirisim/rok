import type { CSSProperties } from 'react';

/** Accent colors for game modes and features; pass to kit components as `tint`. */
export const TINTS = {
  play: 'var(--mode-play)',
  daily: 'var(--mode-daily)',
  computer: 'var(--mode-computer)',
  fourplayer: 'var(--mode-fourplayer)',
  bughouse: 'var(--mode-bughouse)',
  handbrain: 'var(--mode-handbrain)',
  vote: 'var(--mode-vote)',
  tournament: 'var(--mode-tournament)',
  games: 'var(--mode-games)',
  green: 'var(--candy-green)',
  pink: 'var(--candy-pink)',
  coral: 'var(--candy-coral)',
  orange: 'var(--candy-orange)',
  yellow: 'var(--candy-yellow)',
  mint: 'var(--candy-mint)',
  sky: 'var(--candy-sky)',
  blue: 'var(--candy-blue)',
  grape: 'var(--candy-grape)',
} as const;

export type Tint = keyof typeof TINTS;

/** Sets `--tint` for a subtree; children use `var(--tint)` in arbitrary Tailwind values. */
export function tintStyle(tint: Tint): CSSProperties {
  return { '--tint': TINTS[tint] } as CSSProperties;
}
