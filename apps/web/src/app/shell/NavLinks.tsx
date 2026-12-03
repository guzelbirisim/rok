import { Link, useRouterState } from '@tanstack/react-router';
import { cn } from '@/lib/utils';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Illustration } from '@/ui/kit/Illustration';
import { tintStyle } from '@/ui/kit/tints';
import { isNavActive, NAV_ITEMS } from './nav';

/** Bottom tab bar for phones and narrow Discord windows. */
export function BottomTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-[color-mix(in_oklab,var(--background)_88%,transparent)] px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
    >
      <ul className="mx-auto flex max-w-md justify-between">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(item.href, pathname);
          return (
            <li key={item.href} className="flex-1">
              <HrefLink
                href={item.href}
                style={tintStyle(item.tint)}
                aria-current={active ? 'page' : undefined}
                className="group flex flex-col items-center gap-0.5 rounded-2xl py-1 font-display text-xs font-semibold text-muted-foreground outline-none transition-colors focus-visible:ring-4 focus-visible:ring-ring/60 aria-[current=page]:text-foreground"
              >
                <span
                  className={cn(
                    'grid h-8 w-12 place-items-center rounded-full transition-all duration-200 group-active:scale-90',
                    active && 'bg-(--tint) text-white shadow-[0_3px_0_color-mix(in_oklab,var(--tint)_55%,black)]',
                  )}
                >
                  <item.icon className="size-5" strokeWidth={2.4} />
                </span>
                {item.label}
              </HrefLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Compact left rail with icons and labels for wide screens. */
export function NavRail() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav
      aria-label="Main"
      // Short windows (Discord's focused view) squeeze the rail and let it scroll itself, never the page.
      className="sticky top-0 hidden h-dvh w-24 shrink-0 flex-col items-center gap-2 overflow-y-auto overscroll-contain border-r bg-card/40 py-4 [scrollbar-width:none] md:flex [@media(max-height:600px)]:gap-1 [@media(max-height:600px)]:py-2"
    >
      <Link
        to="/"
        aria-label="chessdc home"
        title="Home"
        className="mb-3 shrink-0 rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-ring/60 [@media(max-height:600px)]:mb-1"
      >
        <Logo />
      </Link>
      <ul className="flex flex-col gap-1.5">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(item.href, pathname);
          return (
            <li key={item.href}>
              <HrefLink
                href={item.href}
                style={tintStyle(item.tint)}
                aria-current={active ? 'page' : undefined}
                className="group flex w-20 flex-col items-center gap-1 rounded-2xl py-2 font-display text-xs font-semibold text-muted-foreground outline-none transition-colors hover:bg-white/5 hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60 aria-[current=page]:text-foreground [@media(max-height:600px)]:py-1"
              >
                <span
                  className={cn(
                    'grid size-11 place-items-center rounded-2xl bg-surface-2 transition-all duration-200 group-hover:-translate-y-0.5 group-active:scale-90',
                    active && 'bg-(--tint) text-white shadow-[0_4px_0_color-mix(in_oklab,var(--tint)_55%,black)]',
                  )}
                >
                  <item.icon className="size-5.5" strokeWidth={2.4} />
                </span>
                {item.label}
              </HrefLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The pawn mascot in a candy bubble. */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'grid size-12 place-items-center rounded-2xl bg-[linear-gradient(150deg,var(--candy-green),#3f8a22)] shadow-[0_4px_0_#2d6618]',
        className,
      )}
    >
      <Illustration name="chessPawn" className="size-9 drop-shadow-[0_2px_2px_rgb(0_0_0/0.3)]" />
    </span>
  );
}
