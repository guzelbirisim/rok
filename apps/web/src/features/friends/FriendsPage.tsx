import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { RATING_POOLS } from '@rok/rules';
import type { FriendRow, InviteView, RatingPool } from '@rok/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { UserPlusIcon, UsersIcon, XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { isDiscord, loadDiscordSdk } from '@/lib/discord';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { SearchField } from '@/ui/kit/SearchField';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { useHub } from '../hub/HubProvider';
import { PlayTabs } from '../hub/PlayTabs';
import { RatingRows } from '../leaderboard/RatingRows';
import { describeSetup, modeInfo } from '../modes/registry';
import { CATEGORY_LABEL } from '../modes/shared/timeControl';
import { ExpiryRing } from '../play/ExpiryRing';
import { useOpenSession } from '../session/openSession';
import { friendsConnectedBefore, useCircleIds, useDiscordFriends } from './discordFriends';
import { FriendRows, useFriends } from './FriendRows';

/** From this many people a search box helps. */
const SEARCH_FROM = 9;

/**
 * /friends: who's online in any server or on the website, challenges between you, and a leaderboard of just your
 * friends. Discord friends need a yes from the player (asked here only); without one it's the people you've played.
 */
export function FriendsPage() {
  const ids = useCircleIds();
  const { view, reload } = useFriends(ids);
  const { hub } = useHub();
  const connect = useDiscordFriends((s) => s.connect);
  const status = useDiscordFriends((s) => s.status);
  useEffect(() => {
    if (status === 'idle' && friendsConnectedBefore()) void connect();
  }, [status, connect]);

  return (
    <div className="flex flex-col gap-5 pt-1">
      <PlayTabs />
      <h1 className="arcade-title text-3xl sm:text-4xl">
        <Trans>Friends</Trans>
      </h1>
      {hub && hub.invites.length > 0 && <Invites invites={hub.invites} />}
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <div className="flex flex-col gap-4">
          {isDiscord && status !== 'ready' && <ConnectPanel />}
          <PeoplePanel rows={view?.rows ?? null} discord={ids !== null} onBlocked={reload} />
          {ids !== null && <OthersPanel />}
        </div>
        <FriendsBoard ids={ids} />
      </div>
    </div>
  );
}

/** Before Discord is asked: what sharing the friends list does, and that Rok works without it. */
function ConnectPanel() {
  const { status, connect } = useDiscordFriends();
  const refused = status === 'refused';
  return (
    <Panel glow="blue" className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <Illustration name="wavingHand" className="size-12 shrink-0" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-base font-extrabold">
            {refused ? <Trans>Discord didn't share your friends</Trans> : <Trans>See your Discord friends here</Trans>}
          </h2>
          <p className="text-sm font-semibold text-muted-foreground">
            {refused ? (
              <Trans>No problem, everything else works. You can still challenge people you've played with.</Trans>
            ) : (
              <Trans>
                Play friends in any server. Discord asks you first, and Rok never saves your friends list: it's read when you open this page
                and forgotten when you close Rok.
              </Trans>
            )}
          </p>
        </div>
      </div>
      <Button variant="discord" disabled={status === 'loading'} onClick={() => void connect()}>
        <UsersIcon /> {refused ? <Trans>Ask Discord again</Trans> : <Trans>Show my Discord friends</Trans>}
      </Button>
    </Panel>
  );
}

function PeoplePanel({ rows, discord, onBlocked }: { rows: FriendRow[] | null; discord: boolean; onBlocked: () => void }) {
  const { t } = useLingui();
  const [query, setQuery] = useState('');
  const online = rows?.filter((r) => r.status.kind !== 'offline').length ?? 0;
  const q = query.trim().toLocaleLowerCase();
  const shown = rows?.filter((r) => r.user.name.toLocaleLowerCase().includes(q)) ?? [];
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        {discord ? <Trans>Friends on Rok</Trans> : <Trans>People you've played with</Trans>}
        {online > 0 && <Chip tint="primary">{t`${online} online`}</Chip>}
        <InfoHint title={msg`Challenge anyone here`}>
          <Trans>
            They can be in another Discord server or on the website: tap Challenge and they get a pop-up. Settings has switches to hide that
            you're online or to take no challenges.
          </Trans>
        </InfoHint>
      </h2>
      {rows === null ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm font-semibold text-muted-foreground">
          {discord ? (
            <Trans>None of your friends play Rok yet. Tell one about it below!</Trans>
          ) : isDiscord ? (
            <Trans>Nobody yet. Play someone, and they show up here.</Trans>
          ) : (
            <Trans>Nobody yet. Play someone, and they show up here. Your Discord friends show when you open Rok inside Discord.</Trans>
          )}
        </p>
      ) : (
        <>
          {rows.length >= SEARCH_FROM && <SearchField value={query} onChange={setQuery} label={t`Find someone`} />}
          {shown.length > 0 ? (
            <FriendRows rows={shown} onBlocked={onBlocked} />
          ) : (
            <p className="text-sm font-semibold text-muted-foreground">
              <Trans>Nobody by that name.</Trans>
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

const OTHERS_SHOWN = 8;

/** Discord friends without Rok: they're one shared link away. Their names stay in this page. */
function OthersPanel() {
  const { t } = useLingui();
  const others = useDiscordFriends((s) => s.others);
  const [query, setQuery] = useState('');
  if (others.length === 0) return null;
  const q = query.trim().toLocaleLowerCase();
  const matching = others.filter((f) => f.name.toLocaleLowerCase().includes(q));
  const more = matching.length - OTHERS_SHOWN;
  const invite = async () => {
    try {
      const sdk = await loadDiscordSdk();
      const { success } = await sdk.commands.shareLink({ message: t`Up for a game of chess?`, custom_id: '/friends' });
      if (success) track('friends', { action: 'invited' });
    } catch (err) {
      console.warn('Discord share failed', err);
      toast.error(t`Discord couldn't open the share window.`);
    }
  };
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <h2 className="arcade-label flex-1 text-sm text-accent">
          <Trans>Not on Rok yet</Trans> <Chip>{others.length}</Chip>
        </h2>
        <Button size="sm" variant="secondary" onClick={() => void invite()}>
          <UserPlusIcon /> <Trans>Invite</Trans>
        </Button>
      </div>
      {others.length > OTHERS_SHOWN && <SearchField value={query} onChange={setQuery} label={t`Find a friend`} />}
      <ul className="flex flex-wrap gap-1.5">
        {matching.slice(0, OTHERS_SHOWN).map((f) => (
          <li key={f.id} className="max-w-full truncate rounded-[10px] bg-muted px-2.5 py-1 text-xs font-bold">
            {f.name}
          </li>
        ))}
        {more > 0 && (
          <li className="px-1 py-1 text-xs font-bold text-muted-foreground">
            <Trans>and {more} more</Trans>
          </li>
        )}
      </ul>
    </Panel>
  );
}

/** Challenges from and to people outside your room, with their answers. */
function Invites({ invites }: { invites: InviteView[] }) {
  return (
    <Panel glow="yellow" className="flex flex-col gap-2.5 p-4">
      <h2 className="arcade-label text-sm text-star">
        <Trans>Challenges</Trans>
      </h2>
      <ul className="flex flex-col gap-2">
        {invites.map((v) => (
          <InviteRow key={v.id} invite={v} />
        ))}
      </ul>
    </Panel>
  );
}

function InviteRow({ invite }: { invite: InviteView }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const me = useUser();
  const openSession = useOpenSession();
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const accept = useMutation(trpc.friends.accept.mutationOptions({ onSuccess: ({ sessionId }) => openSession(sessionId), onError }));
  const close = useMutation(trpc.friends.close.mutationOptions({ onError }));
  const incoming = invite.to.id === me.id;
  const other = incoming ? invite.from : invite.to;
  const game = `${t(modeInfo(invite.setup.mode).label)} ${t(describeSetup(invite.setup))}`;
  return (
    <li className="flex min-w-0 items-center gap-2.5">
      <UserAvatar user={other} size="sm" connection="online" />
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-sm font-bold">{other.name}</span>
        <span className="truncate text-xs font-bold text-muted-foreground">
          {incoming ? t`challenges you · ${game}` : t`waiting for an answer · ${game}`}
        </span>
      </span>
      <ExpiryRing challenge={invite} />
      <Button
        size="icon-sm"
        variant="secondary"
        aria-label={incoming ? t`Decline` : t`Cancel challenge`}
        disabled={close.isPending}
        onClick={() => close.mutate({ id: invite.id })}
      >
        <XIcon />
      </Button>
      {incoming && (
        <Button size="sm" disabled={accept.isPending} onClick={() => accept.mutate({ id: invite.id })}>
          <Trans>Play</Trans>
        </Button>
      )}
    </li>
  );
}

/** You and your friends by Everyone rating. */
function FriendsBoard({ ids }: { ids: string[] | null }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const [pool, setPool] = useState<RatingPool>('blitz');
  const board = useQuery(trpc.friends.board.queryOptions({ ids, pool }));
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label text-sm text-accent">
        <Trans>Friends leaderboard</Trans>
      </h2>
      <ToggleGroup
        type="single"
        value={pool}
        onValueChange={(v) => v && setPool(v as RatingPool)}
        className="grid grid-cols-[repeat(3,minmax(min-content,1fr))]"
        aria-label={t`Speed`}
      >
        {RATING_POOLS.map((p) => (
          <ToggleGroupItem key={p} value={p} className="min-h-9 px-2 text-xs">
            {t(CATEGORY_LABEL[p])}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {board.isPending ? (
        <Skeleton className="h-32" />
      ) : board.isError ? (
        <p className="text-sm font-semibold text-muted-foreground">{errorMessage(board.error)}</p>
      ) : board.data.entries.length === 0 ? (
        <EmptyState
          illustration="trophy"
          title={msg`No ratings yet`}
          description={msg`Play a rated Classic game at this speed, and you and your friends show up here.`}
          className="py-2"
        />
      ) : (
        <RatingRows entries={board.data.entries} me={null} />
      )}
    </Panel>
  );
}
