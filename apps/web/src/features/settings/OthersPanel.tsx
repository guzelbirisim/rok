import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { PlayerPrefs, SetPrefsInput } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { LevelPick } from '../hub/FindOpponent';
import { useHub } from '../hub/HubProvider';
import { useReminder } from '../hub/ReminderBell';
import { useBlock } from '../safety/PlayerMenu';
import { SwitchRow } from './SwitchRow';

/** How other players see and reach you, kept on the server: boards, online status, challenges, blocks. */
export function OthersPanel() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { hub } = useHub();
  const arena = useReminder('arena');
  const opponent = useReminder('opponent');
  const key = trpc.hub.prefs.queryKey();
  const { data: prefs } = useQuery(trpc.hub.prefs.queryOptions());
  const set = useMutation(
    trpc.hub.setPrefs.mutationOptions({
      // Shown right away; the server's answer settles it.
      onMutate: (patch) => queryClient.setQueryData(key, (old) => old && { ...old, ...patch }),
      onError: (err) => toast.error(errorMessage(err)),
      onSettled: () => {
        void queryClient.invalidateQueries({ queryKey: key });
        void queryClient.invalidateQueries({ queryKey: trpc.rating.board.queryKey() });
      },
    }),
  );
  const row = (name: 'hideFromBoard' | 'hideOnline' | 'noInvites', on: (p: PlayerPrefs) => boolean) => ({
    checked: prefs ? on(prefs) : false,
    disabled: !prefs,
    onCheckedChange: (value: boolean) => set.mutate({ [name]: !value } as SetPrefsInput),
  });
  return (
    <Panel className="flex flex-col px-4 pt-3 pb-1">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        <Trans>You and other players</Trans>
        <InfoHint title={msg`You and other players`}>
          <Trans>These are kept with your account, so they're the same on every device.</Trans>
        </InfoHint>
      </h2>
      {prefs?.canPickLevel && (
        <div className="border-ink border-b-2 py-3">
          <LevelPick />
        </div>
      )}
      <SwitchRow
        title={<Trans>Show me on leaderboards</Trans>}
        hint={<Trans>Your rating still shows on your profile and in games</Trans>}
        {...row('hideFromBoard', (p) => !p.hideFromBoard)}
      />
      <SwitchRow
        title={<Trans>Show when I'm online</Trans>}
        hint={<Trans>On Friends pages and your profile. People in your room always see you.</Trans>}
        {...row('hideOnline', (p) => !p.hideOnline)}
      />
      <SwitchRow
        title={<Trans>Take challenges from outside my room</Trans>}
        hint={<Trans>A pop-up when someone in another server or on the website wants a game</Trans>}
        {...row('noInvites', (p) => !p.noInvites)}
      />
      <SwitchRow
        title={<Trans>Open Arena reminder</Trans>}
        hint={<Trans>A Discord message 15 minutes before each Open Arena. Rok sends one now to check it works.</Trans>}
        checked={arena.on}
        disabled={arena.pending}
        onCheckedChange={arena.set}
      />
      <SwitchRow
        title={<Trans>Tell me when someone is looking</Trans>}
        hint={
          <Trans>A Discord message when someone near your rating wants a game, at most 3 a day. Rok sends one now to check it works.</Trans>
        }
        checked={opponent.on}
        disabled={opponent.pending}
        onCheckedChange={opponent.set}
      />
      <Blocked />
      {hub?.maintainer && (
        <Button asChild size="sm" variant="quiet" className="my-2 self-start">
          <Link to="/maintain">
            <Trans>Maintainer page</Trans>
          </Link>
        </Button>
      )}
    </Panel>
  );
}

function Blocked() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const { data: people } = useQuery(trpc.safety.blocked.queryOptions());
  const { unblock, pending } = useBlock();
  if (!people?.length) return null;
  return (
    <div className="flex flex-col gap-2 py-3">
      <span className="font-extrabold">
        <Trans>Blocked players</Trans>
      </span>
      <ul className="flex flex-col gap-2">
        {people.map((user) => {
          const { name } = user;
          return (
            <li key={user.id} className="flex min-w-0 items-center gap-2.5">
              <UserAvatar user={user} size="sm" />
              <span className="min-w-0 flex-1 truncate text-sm font-bold">{name}</span>
              <Button size="sm" variant="secondary" disabled={pending} aria-label={t`Unblock ${name}`} onClick={() => unblock(user)}>
                <Trans>Unblock</Trans>
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
