import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useMatches } from '@tanstack/react-router';
import { RotateCcw } from 'lucide-react';
import { lazy, type ReactNode, Suspense } from 'react';
import { errorMessage } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { routeAccess } from './access';
import { CompactSummary } from './CompactSummary';
import { useGameScreenActive } from './chrome';
import { BottomTabs } from './NavLinks';
import { DrainBanner, UpdatingOverlay } from './ServerStatus';
import { SignInCard } from './SignInCard';
import { Splash } from './Splash';
import { TopBar } from './TopBar';

// Lazy: the note and the changelog behind it load after the first screen.
const WhatsNewNote = lazy(() => import('@/features/settings/WhatsNewNote'));

/**
 * App frame: a top bar with the main menu on wide screens, a bottom tab bar on phones (hidden on
 * game screens); picture-in-picture drops all chrome. The destination route's `staticData.public`
 * decides whether it needs a signed-in user; that gate applies before any layout, compact included.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const status = useSession((s) => s.status);
  const compact = useIsCompact();
  const { isPublic, ownsCompact, isGame } = routeAccess(useMatches());
  const playing = useGameScreenActive();

  if (status === 'loading') return <Splash />;
  if (status === 'error') return <SessionError />;
  const allowed = isPublic || status === 'signedIn';
  const inGame = isGame || playing;
  const updating = <UpdatingOverlay inGame={inGame} />;
  if (compact)
    return (
      <>
        {allowed && ownsCompact ? <main className="h-dvh overflow-hidden">{children}</main> : <CompactSummary />}
        {updating}
      </>
    );
  const tabs = !inGame;

  return (
    // Game screens on phones drop both bars (the game's own header is the first row), so --shell-top is 0 and only a small
    // margin stays under the page (GameFrame and SessionScreen read both). Wide game screens get more width for the side columns.
    <div
      className={cn(
        'flex min-h-dvh flex-col',
        !tabs && 'max-md:[--shell-bottom:calc(1rem+env(safe-area-inset-bottom))] max-md:[--shell-top:0px]',
      )}
    >
      <div className={cn('contents', !tabs && 'max-md:hidden')}>
        <TopBar />
      </div>
      <main className={cn('mx-auto w-full max-w-5xl flex-1 px-4 pt-2 pb-(--shell-bottom)', !tabs && 'max-w-none md:px-7')}>
        <DrainBanner inGame={inGame} />
        {allowed ? children : <SignInCard title={msg`Sign in to play`} className="mt-4" />}
      </main>
      {tabs && <BottomTabs />}
      {/* After an update, once; never over a game, so it waits for the next screen that isn't one. */}
      {!inGame && status === 'signedIn' && (
        <Suspense fallback={null}>
          <WhatsNewNote />
        </Suspense>
      )}
      {updating}
    </div>
  );
}

function SessionError() {
  const { error, retry } = useSession();
  // Rerenders once the language's catalog arrives, so the error text follows it too.
  const { t } = useLingui();
  return (
    <div className="grid min-h-dvh place-items-center">
      <EmptyState
        illustration="dizzyFace"
        title={msg`Couldn't connect`}
        description={error ? errorMessage(error) : t`Something went wrong while signing in.`}
        action={
          <Button onClick={retry}>
            <RotateCcw /> <Trans>Try again</Trans>
          </Button>
        }
      />
    </div>
  );
}
