import { Trans, useLingui } from '@lingui/react/macro';
import { useSubscription } from '@trpc/tanstack-react-query';
import { SparklesIcon, XIcon } from 'lucide-react';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { applyServerEvent, dismissDrainBanner, useDrainBanner, useServerStatus } from '@/stores/serverStatus';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';

/** Follows `server.watch` for the whole visit, signed in or not: updates, planned updates and the server's build. */
export function ServerWatcher() {
  // Signing in or out closes the socket, which ends this subscription for good (`setAuthToken`): follow again then.
  const token = useSession((s) => s.token);
  return <ServerFeed key={token ?? ''} />;
}

function ServerFeed() {
  const trpc = useTRPC();
  useSubscription(trpc.server.watch.subscriptionOptions(undefined, { onData: applyServerEvent }));
  return null;
}

/**
 * Over every screen while Rok restarts for an update. Calm on purpose: nothing is wrong, the game is saved and the
 * server gives the downtime back to the clocks, which hold still here meanwhile (`Clock`). The board stays visible
 * underneath. It goes away when Rok answers again, or the page reloads into the new build.
 */
export function UpdatingOverlay({ inGame }: { inGame: boolean }) {
  const updating = useServerStatus((s) => s.updating);
  const compact = useIsCompact();
  if (!updating) return null;
  return (
    <div
      role="status"
      aria-labelledby="updating-title"
      className={cn(
        'fade-in-0 fixed inset-0 z-40 grid animate-in place-items-center bg-background/45 duration-500',
        compact ? 'p-2' : 'p-4',
      )}
    >
      <Panel
        glow="sky"
        className={cn('flex w-full flex-col items-center text-center', compact ? 'max-w-xs gap-1 p-3' : 'max-w-md gap-2 p-6 sm:p-7')}
      >
        <Illustration name="sparkles" float className={compact ? 'size-8' : 'size-14'} />
        <h2 id="updating-title" className={cn('arcade-title', compact ? 'text-lg' : 'text-2xl sm:text-3xl')}>
          <Trans>Rok is updating</Trans>
        </h2>
        <p className={cn('font-semibold text-muted-foreground', compact ? 'text-xs' : 'text-sm sm:text-base')}>
          {inGame ? (
            <Trans>Back in a few seconds. Your game is saved and the clocks are paused.</Trans>
          ) : (
            <Trans>Back in a few seconds.</Trans>
          )}
        </p>
      </Panel>
    </div>
  );
}

/**
 * While an update is planned: one line above the page, closable for this tab. Games in progress go on; new ones
 * wait until the update is done, which is why the lobby gets its own line.
 */
export function DrainBanner({ inGame }: { inGame: boolean }) {
  const show = useDrainBanner();
  const { t } = useLingui();
  if (!show) return null;
  return (
    <div
      role="status"
      className="fade-in-0 slide-in-from-top-2 mb-3 flex animate-in items-center gap-2.5 rounded-[14px] border-3 border-ink bg-[color-mix(in_oklab,var(--accent)_14%,var(--card))] py-1 pr-1 pl-3 shadow-[0_4px_0_var(--ink)]"
    >
      <SparklesIcon className="size-4 shrink-0 text-accent" aria-hidden />
      <p className="min-w-0 flex-1 py-1 text-sm leading-snug font-semibold">
        {inGame ? (
          <Trans>A short update is coming after your game.</Trans>
        ) : (
          <Trans>Rok updates in a moment. New games start right after.</Trans>
        )}
      </p>
      <Button variant="ghost" size="icon-sm" aria-label={t`Hide this note`} onClick={dismissDrainBanner} className="shrink-0">
        <XIcon />
      </Button>
    </div>
  );
}
