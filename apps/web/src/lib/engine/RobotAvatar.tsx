import { useLingui } from '@lingui/react/macro';
import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { levelName } from './levels';

/** One Arcade color per computer level, from the canvas bot faces: calm cyan for level 1 up to hot red for level 8. */
export const LEVEL_COLORS: readonly string[] = ['#9ff0ff', '#b8ff3c', '#3ce0ff', '#ffe14d', '#ff7a1a', '#ff4fd8', '#a98bff', '#ff3b6b'];

export function levelColor(level: number): string {
  return LEVEL_COLORS[Math.max(0, Math.min(LEVEL_COLORS.length - 1, level - 1))]!;
}

/** Sets `--tint` to the level's color, like `tintStyle` does for kit tints. */
export function levelStyle(level: number): CSSProperties {
  return { '--tint': levelColor(level) } as CSSProperties;
}

const SIZES = { sm: 'size-10', md: 'size-14', lg: 'size-24' };

/** The computer: an Arcade bot face in its level's color. The top two levels glare with red eyes; the master wears a crown. */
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
    </svg>
  );
}

/** Eight little bars, filled up to `level`: how tough the computer is at a glance. */
export function LevelMeter({ level, className }: { level: number; className?: string }) {
  return (
    <span role="img" aria-label={`Strength ${level} of 8`} className={cn('inline-flex items-end gap-0.5', className)}>
      {LEVEL_COLORS.map((color, i) => (
        <span
          key={color}
          // Bars grow left to right like a signal meter.
          style={{ height: `${6 + i * 2}px`, background: i < level ? color : undefined }}
          className={cn('w-1.5 rounded-full', i >= level && 'bg-white/12')}
        />
      ))}
    </span>
  );
}
