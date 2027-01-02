import { msg } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { type MaintainView, type ReportedPlayer, type ReportReason, SUSPEND_DAYS, type Suspension } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCwIcon } from 'lucide-react';
import { useId } from 'react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { Switch } from '@/ui/switch';
import { waitText } from '../hub/search';
import { REASON_TEXT } from './ReportDialog';

/** /maintain: reports, suspensions, the matchmaking switch and its numbers. Only for the ids in MAINTAINER_IDS. */
export function MaintainPage() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const overview = useQuery(trpc.maintain.overview.queryOptions(undefined, { refetchInterval: 30_000 }));
  if (overview.isPending) return <Skeleton className="mt-1 h-80 rounded-[18px]" />;
  if (overview.isError) return <EmptyState illustration="ghost" title={msg`Page not found`} description={errorMessage(overview.error)} />;
  const { data } = overview;
  return (
    <div className="flex flex-col gap-5 pt-1">
      <header className="flex items-end justify-between gap-3">
        <h1 className="arcade-title text-3xl sm:text-4xl">
          <Trans>Maintainer</Trans>
        </h1>
        <Button variant="secondary" size="icon-sm" aria-label={t`Refresh`} onClick={() => void overview.refetch()}>
          <RefreshCwIcon />
        </Button>
      </header>
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <h2 className="arcade-label text-sm text-accent">
            <Trans>Reports</Trans>
          </h2>
          {data.reported.length === 0 && (
            <Panel className="p-4 text-sm font-semibold text-muted-foreground">
              <Trans>Nothing to look at. Nice.</Trans>
            </Panel>
          )}
          {data.reported.map((r) => (
            <Reported key={r.user.id} reported={r} />
          ))}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Matchmaking view={data} />
          <Suspended list={data.suspended} />
        </div>
      </div>
    </div>
  );
}

/** Every maintainer action refreshes the page's numbers. */
function useMaintain() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const options = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.maintain.overview.queryKey() }),
    onError: (err: unknown) => toast.error(errorMessage(err)),
  };
  return {
    suspend: useMutation(trpc.maintain.suspend.mutationOptions(options)),
    dismiss: useMutation(trpc.maintain.dismiss.mutationOptions(options)),
    warn: useMutation(trpc.maintain.warn.mutationOptions(options)),
    lift: useMutation(trpc.maintain.lift.mutationOptions(options)),
    setMatchmaking: useMutation(trpc.maintain.setMatchmaking.mutationOptions(options)),
  };
}

/** The reason reported most, which a warning or suspension is for. */
function mainReason(reports: ReportedPlayer['reports']): ReportReason {
  const counts = Map.groupBy(reports, (r) => r.reason);
  return [...counts].sort(([, a], [, b]) => b.length - a.length)[0]![0];
}

function Reported({ reported: { user, reports, warnings, suspension } }: { reported: ReportedPlayer }) {
  const { t, i18n } = useLingui();
  const { suspend, dismiss, warn } = useMaintain();
  const reason = mainReason(reports);
  const about = t(REASON_TEXT[reason].short);
  const busy = suspend.isPending || dismiss.isPending || warn.isPending;
  const { name } = user;
  const times = warnings.length;
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <UserAvatar user={user} size="md" />
        <HrefLink href={`/u/${user.id}`} className="min-w-0 flex-1 truncate font-extrabold hover:underline">
          {name}
        </HrefLink>
        <Chip tint="danger">{reports.length}</Chip>
        {suspension && (
          <Chip tint="warning">
            <Trans>Suspended</Trans>
          </Chip>
        )}
      </div>
      <ul className="flex flex-col gap-1.5">
        {reports.map((r) => {
          const by = r.by.name;
          const when = i18n.date(new Date(r.createdAt), { dateStyle: 'medium' });
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
              <span>{t(REASON_TEXT[r.reason].short)}</span>
              <span className="text-xs text-muted-foreground">
                <Trans>
                  by {by}, {when}
                </Trans>
              </span>
              {/* The review's accuracy and best moves are what an engine report is judged by. */}
              {r.gameId && (
                <HrefLink href={`/games/${r.gameId}/review`} className="ml-auto text-xs font-bold text-accent underline">
                  <Trans>Review the game</Trans>
                </HrefLink>
              )}
            </li>
          );
        })}
      </ul>
      {warnings.length > 0 && (
        <p className="rounded-[12px] bg-muted px-3 py-2 text-xs font-bold">
          <Plural value={times} one="Warned # time before:" other="Warned # times before:" />{' '}
          {warnings
            .map((w) => `${t(REASON_TEXT[w.reason].short)} (${i18n.date(new Date(w.createdAt), { dateStyle: 'medium' })})`)
            .join(', ')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => dismiss.mutate({ userId: user.id })}>
          <Trans>Nothing wrong</Trans>
        </Button>
        <ConfirmButton
          size="sm"
          variant="accent"
          title={t`Warn ${name}?`}
          description={t`They get a friendly reminder about this the next time Rok is open: ${about}. They keep playing as before.`}
          confirmLabel={t`Warn`}
          cancelLabel={t`Cancel`}
          disabled={busy}
          onConfirm={() => warn.mutate({ userId: user.id, reason })}
        >
          <Trans>Warn</Trans>
        </ConfirmButton>
        {[...SUSPEND_DAYS, null].map((days) => (
          <ConfirmButton
            key={days ?? 'always'}
            size="sm"
            variant="warning"
            title={t`Suspend ${name}?`}
            description={t`No games with strangers, no Open Arena and no place on the Everyone board. They can still play friends in a room.`}
            confirmLabel={t`Suspend`}
            cancelLabel={t`Cancel`}
            disabled={busy}
            onConfirm={() => suspend.mutate({ userId: user.id, days, reason })}
          >
            {days === null ? <Trans>Until lifted</Trans> : <Trans>{days} d</Trans>}
          </ConfirmButton>
        ))}
      </div>
    </Panel>
  );
}

function Matchmaking({ view: { matchmakingOn, stats } }: { view: MaintainView }) {
  const { i18n } = useLingui();
  const id = useId();
  const { setMatchmaking } = useMaintain();
  const percent = (n: number, of: number) => (of === 0 ? '–' : i18n.number(n / of, { style: 'percent' }));
  const { days } = stats;
  const rows = [
    { label: msg`Online now`, value: i18n.number(stats.online) },
    { label: msg`Looking now`, value: i18n.number(stats.searchingNow) },
    { label: msg`Searches`, value: i18n.number(stats.searches) },
    { label: msg`Searches that found a game`, value: percent(stats.played, stats.searches) },
    { label: msg`Usual wait for a game`, value: stats.medianWaitMs === null ? '–' : waitText(stats.medianWaitMs) },
    { label: msg`Games walked out of`, value: percent(stats.abandoned, stats.games) },
  ];
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer font-extrabold">
          <Trans>Find an opponent is open</Trans>
        </label>
        <Switch
          id={id}
          checked={setMatchmaking.isPending ? setMatchmaking.variables.on : matchmakingOn}
          disabled={setMatchmaking.isPending}
          onCheckedChange={(on) => setMatchmaking.mutate({ on })}
        />
      </div>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-sm font-semibold">
        {rows.map((r) => (
          <div key={r.label.id} className="contents">
            <dt className="text-muted-foreground">{i18n._(r.label)}</dt>
            <dd className="text-right font-extrabold tabular-nums">{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs font-semibold text-muted-foreground">
        <Trans>Counts are from the last {days} days.</Trans>
      </p>
    </Panel>
  );
}

function Suspended({ list }: { list: MaintainView['suspended'] }) {
  const { t, i18n } = useLingui();
  const { lift } = useMaintain();
  if (list.length === 0) return null;
  const until = (s: Suspension) => (s.until === null ? t`until lifted` : t`until ${i18n.date(new Date(s.until), { dateStyle: 'medium' })}`);
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label text-sm text-accent">
        <Trans>Suspended</Trans>
      </h2>
      <ul className="flex flex-col gap-2">
        {list.map(({ user, suspension }) => (
          <li key={user.id} className="flex min-w-0 items-center gap-2.5">
            <UserAvatar user={user} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-sm font-bold">{user.name}</span>
              <span className="truncate text-xs font-semibold text-muted-foreground">
                {t(REASON_TEXT[suspension.reason].short)} · {until(suspension)}
              </span>
            </span>
            <Button size="sm" variant="secondary" disabled={lift.isPending} onClick={() => lift.mutate({ userId: user.id })}>
              <Trans>Lift</Trans>
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
