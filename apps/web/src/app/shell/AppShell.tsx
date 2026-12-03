import { useMatches } from '@tanstack/react-router';
import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { routeAccess } from './access';
import { CompactSummary } from './CompactSummary';
import { useGameScreenActive } from './chrome';
import { BottomTabs } from './NavLinks';
import { SignInCard } from './SignInCard';
import { Splash } from './Splash';
import { TopBar } from './TopBar';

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
  if (compact) return allowed && ownsCompact ? <main className="h-dvh overflow-hidden">{children}</main> : <CompactSummary />;
  const tabs = !(isGame || playing);

  return (
    // Without the tab bar, phones only keep a small margin under the page (GameFrame reads --shell-bottom).
    <div className={cn('flex min-h-dvh flex-col', !tabs && 'max-md:[--shell-bottom:calc(1rem+env(safe-area-inset-bottom))]')}>
      <TopBar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-2 pb-(--shell-bottom)">
        {allowed ? children : <SignInCard title="Sign in to play" className="mt-4" />}
      </main>
      {tabs && <BottomTabs />}
    </div>
  );
}

function SessionError() {
  const { error, retry } = useSession();
  return (
    <div className="grid min-h-dvh place-items-center">
      <EmptyState
        illustration="dizzyFace"
        title="Couldn't connect"
        description={error ?? 'Something went wrong while signing in.'}
        action={
          <Button onClick={retry}>
            <RotateCcw /> Try again
          </Button>
        }
      />
    </div>
  );
}
