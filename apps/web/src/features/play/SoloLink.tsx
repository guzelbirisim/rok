import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { HrefLink } from '@/ui/kit/HrefLink';
import { TINTS, type Tint } from '@/ui/kit/tints';

/**
 * A big tappable card to something you can play alone: the quest, a bot, lessons. `tileOnPhones` makes it a
 * small tile under 640px (icon over the title, the text for screen readers only), so three fit in one row.
 */
export function SoloLink({
  href,
  icon,
  tint,
  title,
  text,
  tileOnPhones = false,
}: {
  href: string;
  icon: ReactNode;
  tint: Tint;
  title: string;
  text: string;
  tileOnPhones?: boolean;
}) {
  return (
    <HrefLink
      href={href}
      className={cn(
        'arcade-panel press-3d flex items-center gap-4 p-4 outline-none [--press-edge:var(--ink)] focus-visible:ring-4 focus-visible:ring-ring/60',
        tileOnPhones && 'max-sm:flex-col max-sm:justify-center max-sm:gap-2 max-sm:px-2 max-sm:py-3 max-sm:text-center',
      )}
    >
      <span
        style={{ background: TINTS[tint] }}
        className={cn(
          'grid size-12 shrink-0 place-items-center rounded-[14px] border-3 border-ink text-ink [&_svg]:size-6',
          tileOnPhones && 'max-sm:size-10 max-sm:[&_svg]:size-5',
        )}
      >
        {icon}
      </span>
      <span className={cn('flex min-w-0 flex-col gap-0.5', tileOnPhones && 'max-sm:items-center')}>
        <span className={cn('arcade-label text-base', tileOnPhones && 'max-sm:text-xs max-sm:break-words')}>{title}</span>
        <span className={cn('truncate text-xs font-bold text-muted-foreground', tileOnPhones && 'max-sm:sr-only')}>{text}</span>
      </span>
    </HrefLink>
  );
}
