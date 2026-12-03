import { useMatches } from '@tanstack/react-router';
import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { routeAccess } from './access';
import { CompactSummary } from './CompactSummary';
import { BottomTabs, NavRail } from './NavLinks';
import { SignInCard } from './SignInCard';
import { Splash } from './Splash';
import { TopStrip } from './TopStrip';

/**
 * App frame. Wide screens get a left rail, narrow ones a bottom tab bar; picture-in-picture
 * drops all chrome. The destination route's `staticData.public` decides whether it needs a
 * signed-in user; that gate applies before any layout, compact included.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const status = useSession((s) => s.status);
  const compact = useIsCompact();
  const { isPublic, ownsCompact } = routeAccess(useMatches());

  if (status === 'loading') return <Splash />;
  if (status === 'error') return <SessionError />;
  const allowed = isPublic || status === 'signedIn';
  if (compact) return allowed && ownsCompact ? <main className="h-dvh overflow-hidden">{children}</main> : <CompactSummary />;

  return (
    <div className="flex min-h-dvh">
      <NavRail />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopStrip />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-2 pb-(--shell-bottom)">
          {allowed ? children : <SignInCard title="Sign in to play" className="mt-4" />}
        </main>
      </div>
      <BottomTabs />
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
