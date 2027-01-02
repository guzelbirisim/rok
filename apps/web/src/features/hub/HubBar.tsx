import { Trans, useLingui } from '@lingui/react/macro';
import { useRouterState } from '@tanstack/react-router';
import { SwordsIcon, XIcon } from 'lucide-react';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { useHub, useServerNow } from './HubProvider';
import { waitText } from './search';
import { useSearchActions } from './useSearch';

const BAR =
  'mb-3 flex items-center gap-2.5 rounded-[14px] border-3 border-ink bg-[color-mix(in_oklab,var(--primary)_14%,var(--card))] py-1 pr-1 pl-3 shadow-[0_4px_0_var(--ink)]';

/**
 * One line over whatever screen you're on: the game you left running, or the search still going while you solve a
 * puzzle. In the page's flow, so it never covers a board.
 */
export function HubBar() {
  const { hub } = useHub();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (!hub) return null;
  // Any live game on screen counts: someone watching doesn't need telling about the one beside it.
  if (hub.sessionId && !pathname.startsWith('/s/')) return <GameBar sessionId={hub.sessionId} />;
  if (hub.search && pathname !== '/play' && !pathname.startsWith('/s/')) return <SearchBar since={hub.search.since} />;
  return null;
}

function GameBar({ sessionId }: { sessionId: string }) {
  return (
    <div role="status" className={BAR}>
      <SwordsIcon className="size-4 shrink-0 text-primary" aria-hidden />
      <p className="min-w-0 flex-1 py-1 text-sm leading-snug font-semibold">
        <Trans>Your game is still going.</Trans>
      </p>
      <Button asChild size="sm" className="mb-0.5 shrink-0">
        <HrefLink href={`/s/${sessionId}`}>
          <Trans>Back in</Trans>
        </HrefLink>
      </Button>
    </div>
  );
}

function SearchBar({ since }: { since: number }) {
  const { t } = useLingui();
  const now = useServerNow();
  const { stop, pending } = useSearchActions();
  const wait = waitText(now - since);
  return (
    <div className={BAR}>
      <span aria-hidden className="size-3 shrink-0 animate-pulse rounded-full bg-primary" />
      <p className="min-w-0 flex-1 py-1 text-sm leading-snug font-semibold">
        <Trans>
          Looking for an opponent <span className="tabular-nums">{wait}</span>
        </Trans>
      </p>
      <Button variant="ghost" size="icon-sm" aria-label={t`Stop looking`} disabled={pending} onClick={stop} className="shrink-0">
        <XIcon />
      </Button>
    </div>
  );
}
