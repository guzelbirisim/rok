import { aiLevel } from '@chessdc/rules';
import { cn } from '@/lib/utils';
import { Illustration } from '@/ui/kit/Illustration';
import { type Tint, tintStyle } from '@/ui/kit/tints';

/** One color per computer level, calm green for level 1 up to hot coral for level 8. */
export const LEVEL_TINTS: readonly Tint[] = ['mint', 'green', 'sky', 'blue', 'grape', 'pink', 'orange', 'coral'];

export function levelTint(level: number): Tint {
  return LEVEL_TINTS[Math.max(0, Math.min(LEVEL_TINTS.length - 1, level - 1))]!;
}

const SIZES = {
  sm: { box: 'size-10 rounded-xl', art: 'size-8', chip: 'size-4 text-[10px]' },
  md: { box: 'size-14 rounded-2xl', art: 'size-11', chip: 'size-5 text-xs' },
  lg: { box: 'size-24 rounded-3xl', art: 'size-20', chip: 'size-7 text-sm' },
};

/** The computer: a robot on its level's color, with the level number in the corner. */
export function RobotAvatar({
  level,
  size = 'md',
  thinking = false,
  className,
}: {
  level: number;
  size?: keyof typeof SIZES;
  /** Wiggles while the computer is choosing a move. */
  thinking?: boolean;
  className?: string;
}) {
  const s = SIZES[size];
  return (
    <span
      style={tintStyle(levelTint(level))}
      role="img"
      aria-label={`Computer level ${level}, ${aiLevel(level).name}`}
      className={cn(
        'relative inline-grid shrink-0 place-items-center bg-[linear-gradient(150deg,color-mix(in_oklab,var(--tint)_80%,white),var(--tint))] shadow-[0_3px_0_color-mix(in_oklab,var(--tint)_55%,black)]',
        s.box,
        className,
      )}
    >
      <Illustration name="robot" className={cn(s.art, thinking && 'animate-wiggle')} />
      <span
        className={cn(
          'absolute -right-1 -bottom-1 grid place-items-center rounded-full bg-background font-display font-bold text-(--tint) ring-2 ring-(--tint)',
          s.chip,
        )}
      >
        {level}
      </span>
    </span>
  );
}

/** Eight little bars, filled up to `level`: how tough the computer is at a glance. */
export function LevelMeter({ level, className }: { level: number; className?: string }) {
  return (
    <span role="img" aria-label={`Strength ${level} of 8`} className={cn('inline-flex items-end gap-0.5', className)}>
      {LEVEL_TINTS.map((tint, i) => (
        <span
          key={tint}
          // Bars grow left to right like a signal meter.
          style={{ ...tintStyle(tint), height: `${6 + i * 2}px` }}
          className={cn('w-1.5 rounded-full', i < level ? 'bg-(--tint)' : 'bg-white/12')}
        />
      ))}
    </span>
  );
}
