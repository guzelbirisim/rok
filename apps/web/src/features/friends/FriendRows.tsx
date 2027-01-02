import { Trans, useLingui } from '@lingui/react/macro';
import type { FriendRow, FriendsView, PublicUser } from '@rok/shared';
import { Link } from '@tanstack/react-router';
import { useSubscription } from '@trpc/tanstack-react-query';
import { CheckIcon, EyeIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { useHub } from '../hub/HubProvider';
import { modeInfo } from '../modes/registry';
import { PlayerMenu } from '../safety/PlayerMenu';
import { ChallengeDialog } from './ChallengeDialog';

/** Follows the people in `ids` (null: the ones you've played with). Keeps the last list while a new one is on its way. */
export function useFriends(ids: string[] | null): { view: FriendsView | null; reload: () => void } {
  const trpc = useTRPC();
  const sub = useSubscription(trpc.friends.watch.subscriptionOptions({ ids }));
  const last = useRef<FriendsView | null>(null);
  if (sub.data) last.current = sub.data;
  return { view: sub.data ?? last.current, reload: sub.reset };
}

/** People with what they're up to and the button that fits: Challenge, or Watch while they play. */
export function FriendRows({ rows, onBlocked, menu = true }: { rows: readonly FriendRow[]; onBlocked?: () => void; menu?: boolean }) {
  const [challenging, setChallenging] = useState<PublicUser | null>(null);
  return (
    <>
      <ul className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <Row key={row.user.id} row={row} onChallenge={() => setChallenging(row.user)} onBlocked={onBlocked} menu={menu} />
        ))}
      </ul>
      {challenging && <ChallengeDialog user={challenging} onClose={() => setChallenging(null)} />}
    </>
  );
}

function Row({
  row: { user, status, canChallenge },
  onChallenge,
  onBlocked,
  menu,
}: {
  row: FriendRow;
  onChallenge: () => void;
  onBlocked?: () => void;
  menu: boolean;
}) {
  const { t } = useLingui();
  const { hub } = useHub();
  const sent = hub?.invites.some((v) => v.to.id === user.id) ?? false;
  const mode = status.kind === 'playing' ? t(modeInfo(status.mode).label) : '';
  const { name } = user;
  return (
    <li className="flex min-h-11 min-w-0 items-center gap-2.5">
      <UserAvatar user={user} size="sm" connection={status.kind === 'offline' ? 'offline' : 'online'} />
      <Link to="/u/$id" params={{ id: user.id }} className="flex min-w-0 flex-1 flex-col leading-tight hover:underline">
        <span className="truncate text-sm font-bold">{name}</span>
        <span className="truncate text-xs font-bold text-muted-foreground">
          {status.kind === 'online' ? t`Online` : status.kind === 'playing' ? t`In ${mode}` : t`Offline`}
        </span>
      </Link>
      {status.kind === 'playing' ? (
        <Button asChild size="sm" variant="secondary">
          <HrefLink href={`/s/${status.sessionId}`} aria-label={t`Watch ${name}`}>
            <EyeIcon /> <Trans>Watch</Trans>
          </HrefLink>
        </Button>
      ) : (
        canChallenge && (
          <Button
            size="sm"
            variant={sent ? 'secondary' : 'primary'}
            disabled={sent || hub?.sessionId != null}
            aria-label={sent ? t`Challenge sent to ${name}` : t`Challenge ${name}`}
            onClick={onChallenge}
          >
            {sent && <CheckIcon />}
            {sent ? <Trans>Sent</Trans> : <Trans>Challenge</Trans>}
          </Button>
        )
      )}
      {menu && <PlayerMenu user={user} onBlocked={onBlocked} />}
    </li>
  );
}
