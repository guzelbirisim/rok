import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { LogIn, WifiOff } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useRoom } from '@/features/room/RoomProvider';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { HOME_PATH } from './access';
import { FullscreenButton } from './FullscreenButton';
import { TopNav } from './NavLinks';
import { RokLogo } from './RokLogo';

// Radix Menu (and its focus/scroll helpers) loads right after the first paint instead of with it.
const LazyUserMenu = lazy(() => import('./UserMenu').then((m) => ({ default: m.UserMenu })));
// The streak reads daily.today, whose types come from @rok/shared: keep it out of the entry chunk.
const LazyShellStreak = lazy(() => import('./ShellStreak').then((m) => ({ default: m.ShellStreak })));

/**
 * Top bar: logo and wordmark, the main menu (md and up; phones use the bottom tabs) and the
 * profile chip with the streak. Under 640px of height it shrinks to 56px: logo only, icon tabs.
 */
export function TopBar() {
  const { t } = useLingui();
  return (
    <header className="sticky top-0 z-20 flex h-(--shell-top) shrink-0 items-center gap-3 bg-[color-mix(in_oklab,var(--background)_88%,transparent)] px-4 backdrop-blur-md md:gap-4.5 md:px-7 md:pt-3.5 [@media(max-height:639px)]:pt-0">
      <Link
        to={HOME_PATH}
        aria-label={t`Rok, today's quest`}
        className="flex items-center gap-2.5 rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
      >
        <RokLogo className="h-9 w-8 md:h-11 md:w-10 [@media(max-height:639px)]:h-9 [@media(max-height:639px)]:w-8" />
        <span className="arcade-title text-[26px] text-primary md:text-[28px] md:[@media(max-height:639px)]:hidden">ROK</span>
      </Link>
      <div className="hidden flex-1 md:flex">
        <TopNav />
      </div>
      <div className="ml-auto flex items-center gap-3 md:ml-0">
        <FullscreenButton />
        <ConnectionProblem />
        <ProfileChip />
      </div>
    </header>
  );
}

/** Only shown when the room connection is down; a live connection needs no badge. */
function ConnectionProblem() {
  const { status, error } = useRoom();
  const { t } = useLingui();
  if (status !== 'error') return null;
  const label = error ?? t`Can't reach the room`;
  return (
    <span
      title={label}
      role="status"
      aria-label={label}
      className="grid size-9 place-items-center rounded-full bg-surface-2 text-destructive"
    >
      <WifiOff className="size-4.5" />
    </span>
  );
}

function ProfileChip() {
  const { status, user, signIn, signOut } = useSession();
  if (status === 'signedOut')
    return (
      <Button variant="discord" size="sm" onClick={() => signIn()}>
        <LogIn /> <Trans>Sign in</Trans>
      </Button>
    );
  if (!user) return null;
  return (
    <div className="arcade-panel flex items-center gap-2 p-1 pr-3 md:gap-2.5 md:p-1.5 md:pr-3.5 [@media(max-height:639px)]:p-1 [@media(max-height:639px)]:pr-3">
      <Suspense fallback={<UserAvatar user={user} size="md" />}>
        <LazyUserMenu user={user} onSignOut={signOut} />
      </Suspense>
      <Suspense fallback={null}>
        <LazyShellStreak />
      </Suspense>
    </div>
  );
}
