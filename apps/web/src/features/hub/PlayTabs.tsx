import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useRouterState } from '@tanstack/react-router';
import { type LucideIcon, SwordsIcon, TrophyIcon, UsersIcon, ZapIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { HrefLink } from '@/ui/kit/HrefLink';
import { useHub } from './HubProvider';

const TABS: readonly { href: string; label: MessageDescriptor; icon: LucideIcon }[] = [
  { href: '/play', label: msg`Play`, icon: SwordsIcon },
  { href: '/friends', label: msg`Friends`, icon: UsersIcon },
  { href: '/tournaments', label: msg`Tournaments`, icon: ZapIcon },
  { href: '/leaderboard', label: msg`Leaderboard`, icon: TrophyIcon },
];

/** The pages behind the Play tab, side by side, with how many people are online. On top of each of them. */
export function PlayTabs() {
  const { t } = useLingui();
  const { hub } = useHub();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const current = useRef<HTMLLIElement>(null);
  // On a narrow phone the strip scrolls: the current tab is always the one in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: again for every page
  useEffect(() => {
    // Braces on purpose: newer browsers return a promise here, which React would take for a clean-up.
    current.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname]);
  const live = hub?.arena != null && hub.arena.status !== 'waiting';
  return (
    <div className="flex min-w-0 items-center gap-3">
      <nav
        aria-label={t`Play pages`}
        className="-mx-4 min-w-0 flex-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        <ul className="flex w-max gap-1 rounded-[14px] border-3 border-ink bg-muted p-1">
          {TABS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <li key={href} ref={active ? current : undefined}>
                <HrefLink
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className="arcade-label flex min-h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60 aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground sm:px-3.5"
                >
                  <Icon aria-hidden className="size-4 max-sm:hidden" strokeWidth={2.4} />
                  {t(label)}
                  {href === '/tournaments' && live && (
                    <span className="size-2 animate-pulse rounded-full bg-pink">
                      <span className="sr-only">{t`Live`}</span>
                    </span>
                  )}
                </HrefLink>
              </li>
            );
          })}
        </ul>
      </nav>
      {/* The strip takes the whole row on phones; there Find an opponent says it. */}
      <OnlineCount className="max-sm:hidden" />
    </div>
  );
}

/** "● 128 online": people with Rok open anywhere. */
export function OnlineCount({ className }: { className?: string }) {
  const { t } = useLingui();
  const count = useHub().hub?.online ?? 0;
  if (count === 0) return null;
  return (
    <span
      className={cn('flex shrink-0 items-center gap-1.5 text-xs font-extrabold text-muted-foreground tabular-nums', className)}
      title={t`People with Rok open right now, in Discord and on the website`}
    >
      <span aria-hidden className="size-2 rounded-full bg-primary" />
      {t`${plural(count, { one: '# online', other: '# online' })}`}
    </span>
  );
}
