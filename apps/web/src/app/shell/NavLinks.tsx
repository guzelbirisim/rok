import { useRouterState } from '@tanstack/react-router';
import { HrefLink } from '@/ui/kit/HrefLink';
import { isNavActive, NAV_ITEMS } from './nav';

function usePathname() {
  return useRouterState({ select: (s) => s.location.pathname });
}

/** The main menu in the middle of the top bar (md and up). Short windows drop the labels. */
export function TopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-1 justify-center">
      <ul className="flex gap-2">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(item, pathname);
          return (
            <li key={item.href}>
              <HrefLink
                href={item.href}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                className="arcade-label flex min-h-13 items-center gap-2 rounded-[14px] border-3 border-transparent px-4.5 text-[15px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60 aria-[current=page]:arcade-edge aria-[current=page]:press-3d aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground aria-[current=page]:[--press-edge:var(--primary-edge)] [@media(max-height:639px)]:min-h-10 [@media(max-height:639px)]:px-3"
              >
                <item.icon className="size-5" strokeWidth={2.4} aria-hidden />
                <span className="[@media(max-height:639px)]:sr-only">{item.label}</span>
              </HrefLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Bottom tab bar for phones and narrow Discord windows. */
export function BottomTabs() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t-3 border-ink bg-[color-mix(in_oklab,var(--background)_80%,var(--ink))] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-4 gap-1.5">
        {NAV_ITEMS.map((item) => (
          <li key={item.href}>
            <HrefLink
              href={item.href}
              aria-current={isNavActive(item, pathname) ? 'page' : undefined}
              className="arcade-label flex min-h-13.5 flex-col items-center justify-center gap-1 rounded-[14px] border-3 border-transparent text-[11px] text-muted-foreground outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-95 aria-[current=page]:border-ink aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
            >
              <item.icon className="size-5.5" strokeWidth={2.4} aria-hidden />
              {item.label}
            </HrefLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
