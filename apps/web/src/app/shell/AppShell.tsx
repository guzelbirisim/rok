import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useMatches } from '@tanstack/react-router';
import { RotateCcw } from 'lucide-react';
import { lazy, type ReactNode, Suspense } from 'react';
import { HubBar } from '@/features/hub/HubBar';
import { errorMessage } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { routeAccess } from './access';
import { CompactSummary } from './CompactSummary';
import { useGameScreenActive } from './chrome';
import { BottomTabs } from './NavLinks';
import { DrainBanner, UpdatingOverlay } from './ServerStatus';
import { ShellFrame } from './ShellFrame';
import { SignInCard } from './SignInCard';
import { Splash } from './Splash';
import { TopBar } from './TopBar';

// Lazy: the note and the changelog behind it load after the first screen.
const WhatsNewNote = lazy(() => import('@/features/settings/WhatsNewNote'));

/**
 * App frame: a top bar with the main menu on wide screens, a bottom tab bar on phones (hidden on
 * game screens); picture-in-picture drops all chrome and shows a summary instead of a page that has no compact view.
 * The destination route's `staticData.public` decides whether it needs a signed-in user; that gate applies before any
 * layout, compact included.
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
  return (
    <ShellFrame
      compact={compact}
      inGame={inGame}
      page={allowed ? children : <SignInCard title={msg`Sign in to play`} className="mt-4" />}
      summary={compact && !(allowed && ownsCompact) ? <CompactSummary /> : null}
      topBar={<TopBar />}
      banner={
        <>
          <DrainBanner inGame={inGame} />
          <HubBar />
        </>
      }
      bottomTabs={<BottomTabs />}
      // After an update, once; never over a game, so it waits for the next screen that isn't one.
      note={
        !inGame &&
        status === 'signedIn' && (
          <Suspense fallback={null}>
            <WhatsNewNote />
          </Suspense>
        )
      }
      overlay={<UpdatingOverlay inGame={inGame} />}
    />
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
