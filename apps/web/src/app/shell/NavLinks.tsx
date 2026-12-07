import { useLingui } from '@lingui/react/macro';
import { useRouterState } from '@tanstack/react-router';
import { FlaskConicalIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNavHome } from '@/stores/navHome';
import { HrefLink } from '@/ui/kit/HrefLink';
import { isNavActive, NAV_ITEMS, type NavItem } from './nav';

/** A flask badge on the item's corner; the flask and the chip's word show beside the label where the bar has room. */
function ChipBadge({ item, wide }: { item: NavItem; wide: boolean }) {
  const { i18n } = useLingui();
  if (!item.chip) return null;
  const chip = i18n._(item.chip);
  return (
    <>
      <span
        aria-hidden
        title={chip}
        className={cn(
          'absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full border-2 border-ink bg-candy-mint text-ink',
          wide && 'xl:hidden',
        )}
      >
        <FlaskConicalIcon className="size-3" strokeWidth={2.6} />
      </span>
      {wide && (
        <span
          aria-hidden
          className="hidden items-center gap-0.5 rounded-md bg-candy-mint px-1.5 py-0.5 text-[10px] text-ink xl:inline-flex [@media(max-height:639px)]:hidden"
        >
          <FlaskConicalIcon className="size-3" strokeWidth={2.6} />
          {chip}
        </span>
      )}
      <span className="sr-only">({chip})</span>
    </>
  );
}

/** Which menu item is current: by path, or by the home tab of the live game on screen. */
function useIsActive(): (item: NavItem) => boolean {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const home = useNavHome((s) => s.home);
  return (item) => isNavActive(item, pathname, home);
}

/** The main menu in the middle of the top bar (md and up). Short or narrow windows drop the labels. */
export function TopNav() {
  const isActive = useIsActive();
  const { t, i18n } = useLingui();
  return (
    <nav aria-label={t`Main`} className="flex flex-1 justify-center">
      <ul className="flex gap-2">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.href}>
              <HrefLink
                href={item.href}
                title={item.chip ? `${i18n._(item.label)} (${i18n._(item.chip)})` : i18n._(item.label)}
                aria-current={active ? 'page' : undefined}
                className="arcade-label relative flex min-h-13 items-center gap-2 rounded-[14px] border-3 border-transparent px-4.5 text-[15px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60 aria-[current=page]:arcade-edge aria-[current=page]:press-3d aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground aria-[current=page]:[--press-edge:var(--primary-edge)] max-lg:px-3 [@media(max-height:639px)]:min-h-10 [@media(max-height:639px)]:px-3"
              >
                <item.icon className="size-5" strokeWidth={2.4} aria-hidden />
                {/* Under lg five labels, the logo and the profile chip don't fit in one row (768 to about 960px wide). */}
                <span className="max-lg:sr-only [@media(max-height:639px)]:sr-only">{i18n._(item.label)}</span>
                <ChipBadge item={item} wide />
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
  const isActive = useIsActive();
  const { t, i18n } = useLingui();
  return (
    <nav
      aria-label={t`Main`}
      className="fixed inset-x-0 bottom-0 z-30 border-t-3 border-ink bg-[color-mix(in_oklab,var(--background)_80%,var(--ink))] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
    >
      {/* Equal tabs, except that a label too long for a fifth (French "Apprendre") widens its own tab. */}
      <ul className="mx-auto flex max-w-md gap-1.5">
        {NAV_ITEMS.map((item) => (
          <li key={item.href} className="flex-1">
            <HrefLink
              href={item.href}
              aria-current={isActive(item) ? 'page' : undefined}
              className="arcade-label relative flex min-h-13.5 flex-col items-center justify-center gap-1 rounded-[14px] border-3 border-transparent px-1 text-[11px] text-muted-foreground outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-95 aria-[current=page]:border-ink aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
            >
              <item.icon className="size-5.5" strokeWidth={2.4} aria-hidden />
              {i18n._(item.label)}
              <ChipBadge item={item} wide={false} />
            </HrefLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
