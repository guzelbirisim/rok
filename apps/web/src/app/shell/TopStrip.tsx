import { Link } from '@tanstack/react-router';
import { LogIn, Wifi, WifiOff } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useRoom } from '@/features/room/RoomProvider';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { AvatarStack } from '@/ui/kit/AvatarStack';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Logo } from './NavLinks';

// Radix Menu (and its focus/scroll helpers) loads right after the first paint instead of with it.
const LazyUserMenu = lazy(() => import('./UserMenu').then((m) => ({ default: m.UserMenu })));

/** Top bar: logo on phones, who's in the room, connection state and the user menu. */
export function TopStrip() {
  const { snapshot } = useRoom();
  const members = snapshot?.members ?? [];
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 bg-[color-mix(in_oklab,var(--background)_85%,transparent)] px-4 backdrop-blur-md">
      <Link
        to="/"
        aria-label="chessdc home"
        className="flex items-center gap-2 rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-ring/60 md:hidden"
      >
        <Logo className="size-10 rounded-xl [&_img]:size-7" />
        <span className="font-display text-xl font-semibold tracking-wide">chessdc</span>
      </Link>
      <div className="ml-auto flex items-center gap-3">
        {members.length > 0 && (
          <span className="hidden items-center gap-2 sm:flex">
            <AvatarStack users={members} max={4} size="sm" />
            <span className="text-sm font-semibold text-muted-foreground">
              {members.length === 1 ? 'Just you' : `${members.length} here`}
            </span>
          </span>
        )}
        <ConnectionDot />
        <UserMenu />
      </div>
    </header>
  );
}

function ConnectionDot() {
  const { status, error } = useRoom();
  if (status === 'none') return null;
  const label = status === 'live' ? 'Connected' : status === 'error' ? (error ?? "Can't reach the room") : 'Connecting…';
  return (
    <span title={label}>
      <span
        role="status"
        aria-label={label}
        className={cn(
          'grid size-9 place-items-center rounded-full bg-surface-2 [&_svg]:size-4.5',
          status === 'live' && 'text-candy-mint',
          status === 'connecting' && 'animate-pulse text-candy-yellow',
          status === 'error' && 'text-destructive',
        )}
      >
        {status === 'error' ? <WifiOff /> : <Wifi />}
      </span>
    </span>
  );
}

function UserMenu() {
  const { status, user, signIn, signOut } = useSession();
  if (status === 'signedOut')
    return (
      <Button variant="discord" size="sm" onClick={() => signIn()}>
        <LogIn /> Sign in
      </Button>
    );
  if (!user) return null;
  return (
    <Suspense fallback={<UserAvatar user={user} size="md" />}>
      <LazyUserMenu user={user} onSignOut={signOut} />
    </Suspense>
  );
}
