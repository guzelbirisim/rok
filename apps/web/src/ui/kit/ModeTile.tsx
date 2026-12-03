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
  hero: 'min-h-36 rounded-3xl p-5 sm:min-h-44 sm:p-6 [--press-depth:6px]',
  md: 'min-h-32 rounded-3xl p-4 sm:min-h-36',
  sm: 'min-h-16 items-center rounded-2xl px-4 py-3 [--press-depth:4px]',
};

const ART = {
  hero: 'absolute -right-2 -bottom-3 size-32 sm:size-40 rotate-6 group-hover:rotate-0 group-hover:scale-110',
  md: 'absolute -right-3 -bottom-3 size-20 sm:size-24 rotate-6 group-hover:rotate-0 group-hover:scale-110',
  sm: 'size-11 group-hover:scale-110 group-hover:-rotate-6',
};

/** Big, bright, illustrated tile that links to a game mode. */
export function ModeTile({ href, title, subtitle, illustration, tint, tag, size = 'md', className }: ModeTileProps) {
  return (
    <HrefLink
      href={href}
      style={tintStyle(tint)}
      className={cn(
        'group press-3d relative isolate flex overflow-hidden text-white outline-none [--press-edge:color-mix(in_oklab,var(--tint)_50%,black)] focus-visible:ring-4 focus-visible:ring-ring/70',
        'bg-[linear-gradient(150deg,color-mix(in_oklab,var(--tint)_88%,white)_0%,var(--tint)_45%,color-mix(in_oklab,var(--tint)_72%,black)_100%)]',
        size === 'sm' ? 'flex-row gap-3' : 'flex-col justify-end',
        SIZES[size],
        className,
      )}
    >
      {/* Soft shine blobs give the tile a toy-like, glossy look. */}
      <span aria-hidden className="absolute -top-10 -left-6 -z-10 size-32 rounded-full bg-white/18 blur-sm" />
      <span aria-hidden className="absolute top-3 right-6 -z-10 size-10 rounded-full bg-white/12" />
      {/* Bottom shade keeps white text readable on light tints like yellow. */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-linear-to-t from-black/22 to-transparent" />
      {tag && (
        <span className="absolute top-3 right-3 rounded-full bg-black/25 px-2.5 py-0.5 font-display text-xs font-semibold tracking-wide">
          {tag}
        </span>
      )}
      <Illustration
        name={illustration}
        className={cn('-z-0 transition-transform duration-300 ease-[cubic-bezier(.34,1.56,.64,1)]', ART[size])}
      />
      <span className={cn('relative flex flex-col', size !== 'sm' && 'pr-16 sm:pr-20', size === 'hero' && 'pr-28 sm:pr-36')}>
        <span
          className={cn(
            'font-display font-semibold leading-tight [text-shadow:0_2px_0_rgb(0_0_0/0.22)]',
            size === 'hero' ? 'text-3xl sm:text-4xl' : size === 'md' ? 'text-xl sm:text-2xl' : 'text-lg',
          )}
        >
          {title}
        </span>
        {subtitle && (
          <span
            className={cn(
              'font-semibold text-white/90 [text-shadow:0_1px_0_rgb(0_0_0/0.2)]',
              size === 'hero' ? 'text-base sm:text-lg' : 'text-sm',
            )}
          >
            {subtitle}
          </span>
        )}
      </span>
    </HrefLink>
  );
}
