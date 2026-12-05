import { Trans, useLingui } from '@lingui/react/macro';
import type { PublicUser } from '@rok/shared';
import { Link } from '@tanstack/react-router';
import { LogOut, Settings } from 'lucide-react';
import { isDiscord } from '@/lib/discord';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu';
import { UserAvatar } from '@/ui/kit/UserAvatar';

/** The signed-in user's avatar menu. Loaded lazily by the top strip, keeping Radix Menu out of the entry chunk. */
export function UserMenu({ user, onSignOut }: { user: PublicUser; onSignOut: () => void }) {
  const { t } = useLingui();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        title={t`Your menu: settings and sign out`}
        className="rounded-[12px] outline-none max-md:[&_[data-slot=avatar]]:size-8 [@media(max-height:639px)]:[&_[data-slot=avatar]]:size-8 transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-95"
      >
        <UserAvatar user={user} size="md" />
        <span className="sr-only">
          <Trans>Your menu</Trans>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="normal-case">{user.name}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <Settings /> <Trans>Settings</Trans>
          </Link>
        </DropdownMenuItem>
        {!isDiscord && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="danger" onSelect={onSignOut}>
              <LogOut /> <Trans>Sign out</Trans>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
