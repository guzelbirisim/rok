import type { IllustrationName } from '@/assets/illustrations';
import { cn } from '@/lib/utils';
import { HrefLink } from './HrefLink';
import { Illustration } from './Illustration';
import { type Tint, tintStyle } from './tints';

export interface ModeTileProps {
  /** In-app path, may include a query: '/play?mode=bughouse'. */
  href: string;
  title: string;
  /** One short line. */
  subtitle?: string;
  illustration: IllustrationName;
  tint: Tint;
  /** Little corner tag, e.g. '2v2' or 'New'. */
  tag?: string;
  /** hero: wide banner; md: grid tile; sm: compact row. */
  size?: 'hero' | 'md' | 'sm';
  className?: string;
}

const SIZES = {
  hero: 'min-h-36 rounded-[22px] p-5 sm:min-h-44 sm:p-6 [--press-depth:7px]',
  md: 'min-h-32 rounded-[18px] p-4 sm:min-h-36 [--press-depth:6px]',
  sm: 'min-h-16 items-center rounded-[14px] px-4 py-3 [--press-depth:5px]',
};

const ART = {
  hero: 'absolute -right-2 -bottom-3 size-32 sm:size-40 rotate-6 group-hover:rotate-0 group-hover:scale-110',
  md: 'absolute -right-3 -bottom-3 size-20 sm:size-24 rotate-6 group-hover:rotate-0 group-hover:scale-110',
  sm: 'size-11 group-hover:scale-110 group-hover:-rotate-6',
};

/** Big, bright Arcade tile that links to a game mode: solid tint, ink outline and edge, ink text. */
export function ModeTile({ href, title, subtitle, illustration, tint, tag, size = 'md', className }: ModeTileProps) {
  return (
    <HrefLink
      href={href}
      style={tintStyle(tint)}
      className={cn(
        'group press-3d arcade-edge relative isolate flex overflow-hidden bg-(--tint) text-ink outline-none [--press-edge:color-mix(in_oklab,var(--tint)_55%,black)] focus-visible:ring-4 focus-visible:ring-ring/70',
        size === 'sm' ? 'flex-row gap-3' : 'flex-col justify-end',
        SIZES[size],
        className,
      )}
    >
      {/* One soft shine keeps the toy look without hurting text contrast. */}
      <span aria-hidden className="absolute -top-12 -left-8 -z-10 size-32 rounded-full bg-white/20" />
      {tag && <span className="arcade-label absolute top-3 right-3 rounded-md bg-ink px-2 py-1 text-[11px] text-white">{tag}</span>}
      <Illustration
        name={illustration}
        className={cn('-z-0 transition-transform duration-300 ease-[cubic-bezier(.34,1.56,.64,1)]', ART[size])}
      />
      <span className={cn('relative flex flex-col gap-1', size !== 'sm' && 'pr-16 sm:pr-20', size === 'hero' && 'pr-28 sm:pr-36')}>
        <span
          className={cn(
            'font-display leading-[0.95]',
            size === 'hero' ? 'text-3xl sm:text-4xl' : size === 'md' ? 'text-xl sm:text-2xl' : 'text-lg',
          )}
        >
          {title}
        </span>
        {subtitle && <span className={cn('font-bold text-ink/80', size === 'hero' ? 'text-base sm:text-lg' : 'text-sm')}>{subtitle}</span>}
      </span>
    </HrefLink>
  );
}
