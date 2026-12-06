import { useLingui } from '@lingui/react/macro';
import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { levelName } from './levels';

/** One Arcade color per computer level, from the canvas bot faces: calm cyan for level 1, hot red for Master, royal indigo for Grandmaster. */
const LEVEL_COLORS: readonly string[] = ['#9ff0ff', '#b8ff3c', '#3ce0ff', '#ffe14d', '#ff7a1a', '#ff4fd8', '#a98bff', '#ff3b6b', '#7b8cff'];

export function levelColor(level: number): string {
  return LEVEL_COLORS[Math.max(0, Math.min(LEVEL_COLORS.length - 1, level - 1))]!;
}

/** Sets `--tint` to the level's color, like `tintStyle` does for kit tints. */
export function levelStyle(level: number): CSSProperties {
  return { '--tint': levelColor(level) } as CSSProperties;
}

const SIZES = { sm: 'size-10', md: 'size-14', lg: 'size-24' };

/** The computer: an Arcade bot face in its level's color. From level 7 up it glares with red eyes; Master wears a crown, Grandmaster a jeweled one. */
export function RobotAvatar({
  level,
  size = 'md',
  thinking = false,
  fill,
  className,
}: {
  level: number;
  size?: keyof typeof SIZES;
  /** Wiggles while the computer is choosing a move. */
  thinking?: boolean;
  /** Face color override, e.g. white on a card already filled with the level color. */
  fill?: string;
  className?: string;
}) {
  const { t } = useLingui();
  const angry = level >= 7;
  const name = t(levelName(level));
  const eye = angry ? '#ff3b6b' : '#b8ff3c';
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-label={t`Computer level ${level}, ${name}`}
      className={cn('shrink-0', SIZES[size], thinking && 'animate-wiggle', className)}
    >
      <rect x="10" y="16" width="44" height="36" rx="10" fill={fill ?? levelColor(level)} stroke="#0b0520" strokeWidth="4" />
      <rect x="18" y="26" width="28" height="14" rx="6" fill="#0b0520" />
      {angry && <path d="M22 31 l5 3 M42 31 l-5 3" stroke={eye} strokeWidth="3" strokeLinecap="round" />}
      <circle cx="26" cy="34" r="3.5" fill={eye} />
      <circle cx="38" cy="34" r="3.5" fill={eye} />
      <path d="M32 16 V8" stroke="#0b0520" strokeWidth="4" strokeLinecap="round" />
      <circle cx="32" cy="7" r="4" fill="#ff4fd8" stroke="#0b0520" strokeWidth="3" />
      {level >= 8 && <path d="M18 14 l6 -8 l8 6 l8 -6 l6 8 z" fill="#ffe14d" stroke="#0b0520" strokeWidth="3" strokeLinejoin="round" />}
      {level >= 9 && <circle cx="32" cy="11" r="2.5" fill="#ff3b6b" stroke="#0b0520" strokeWidth="1.5" />}
    </svg>
  );
}
