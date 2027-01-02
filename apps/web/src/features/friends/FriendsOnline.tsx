import { Trans } from '@lingui/react/macro';
import { ChevronRightIcon } from 'lucide-react';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Panel } from '@/ui/kit/Panel';
import { useCircleIds } from './discordFriends';
import { FriendRows, useFriends } from './FriendRows';

const SHOWN = 3;

/** On the Play page: up to three friends online now, and the way to the Friends page. */
export function FriendsOnline() {
  const { view } = useFriends(useCircleIds());
  const online = view?.rows.filter((r) => r.status.kind !== 'offline') ?? [];
  const more = online.length - SHOWN;
  return (
    <Panel className="flex flex-1 flex-col gap-2.5 p-4">
      <h2>
        <HrefLink
          href="/friends"
          className="arcade-label flex items-center gap-1.5 rounded text-sm text-accent outline-none hover:underline focus-visible:ring-4 focus-visible:ring-ring/60"
        >
          <Trans>Friends online</Trans>
          <ChevronRightIcon aria-hidden className="ml-auto size-4" />
        </HrefLink>
      </h2>
      {online.length > 0 ? (
        <>
          <FriendRows rows={online.slice(0, SHOWN)} menu={false} />
          {more > 0 && (
            <p className="text-xs font-bold text-muted-foreground">
              <Trans>And {more} more on the Friends page.</Trans>
            </p>
          )}
        </>
      ) : (
        <p className="text-sm font-semibold text-muted-foreground">
          <Trans>Nobody right now. Friends in other servers show up here too.</Trans>
        </p>
      )}
    </Panel>
  );
}
