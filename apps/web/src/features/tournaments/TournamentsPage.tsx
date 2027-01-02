import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { TournamentSummary } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { useNow } from '../daily/useNow';
import { PlayTabs } from '../hub/PlayTabs';
import { describeTimeControl } from '../modes/shared/timeControl';
import { RoomGate } from '../play/RoomGate';
import { RoomError } from '../room/RoomError';
import { useRoom } from '../room/RoomProvider';
import { useRoomSearch } from '../room/useRoomSearch';
import { CreateTournament } from './CreateTournament';
import { FormatHowTo } from './FormatHowTo';
import { FORMAT_LABEL, formatCountdown, startTimeLabel } from './format';
import { FORMAT_HELP } from './howTo';
import { OpenArenaCard } from './OpenArenaCard';

/** Live first, then upcoming, then finished. */
const STATUS_ORDER = { running: 0, finishing: 0, waiting: 1, finished: 2 } as const;

/** /tournaments: the Open Arena for everyone, and what's on in this room with a big button to host one. `room`: a website room code from the URL. */
export function TournamentsPage({ room }: { room?: string }) {
  useRoomSearch(room, '/tournaments');
  return (
    <div className="flex flex-col gap-5 pt-1">
      <PlayTabs />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="arcade-title text-3xl sm:text-4xl">
          <Trans>Tournaments</Trans>
        </h1>
        <FormatHowTo format="arena" size="sm" />
      </header>
      <section className="flex flex-col gap-3">
        <h2 className="arcade-label text-sm text-accent">
          <Trans>For everyone</Trans>
        </h2>
        <OpenArenaCard />
      </section>
      <RoomTournaments />
    </div>
  );
}

function RoomTournaments() {
  const { ref, snapshot, status } = useRoom();
  if (!ref)
    return (
      <RoomGate
        title={<Trans>Host your own</Trans>}
        text={<Trans>An Arena or a Round robin with friends needs a room. Open one and send the link around.</Trans>}
      />
    );
  if (!snapshot) {
    if (status === 'error') return <RoomError className="mt-10" />;
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-10" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-64 rounded-[18px]" />
          <Skeleton className="h-64 rounded-[18px]" />
        </div>
      </div>
    );
  }
  const list = snapshot.sections.tournaments ?? [];
  const sorted = [...list].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.createdAt - a.createdAt);
  const create = (
    <CreateTournament
      room={ref}
      memberCount={snapshot.memberCount}
      trigger={
        <Button size="lg">
          <PlusIcon /> <Trans>Host one</Trans>
        </Button>
      }
    />
  );

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="arcade-label text-sm text-accent">
          <Trans>With this room</Trans>
        </h2>
        {list.length > 0 && create}
      </div>
      {list.length === 0 ? (
        <EmptyState
          illustration="trophy"
          title={msg`No tournaments yet`}
          description={msg`An Arena is a fast free-for-all; a Round robin has everyone play everyone. Host one and see who comes out on top.`}
          action={create}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((t) => (
            <TournamentCard key={t.id} t={t} />
          ))}
        </div>
      )}
    </section>
  );
}

const CHIP_TINT = { arena: 'green', roundRobin: 'sky' } as const;

function TournamentCard({ t }: { t: TournamentSummary }) {
  const { i18n } = useLingui();
  const { playerCount, joined } = t;
  const rounds = t.totalRounds;
  const trpc = useTRPC();
  const navigate = useNavigate();
  const finished = t.status === 'finished';
  const live = t.status === 'running' || t.status === 'finishing';
  const canJoin = t.format === 'arena' && (t.status === 'waiting' || t.status === 'running') && !joined;
  const open = () => void navigate({ to: '/tournaments/$id', params: { id: t.id } });
  const join = useMutation(
    trpc.tournaments.join.mutationOptions({
      onSuccess: () => {
        toast.success(i18n._(msg`You're in!`));
        open();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );

  return (
    <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      <Panel className="flex h-full min-h-60 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <Chip tint={finished ? 'orange' : CHIP_TINT[t.format]}>
            {i18n._(FORMAT_LABEL[t.format])} · {i18n._(describeTimeControl(t.timeControl))}
          </Chip>
          <StatusTag t={t} />
        </div>
        <Link
          to="/tournaments/$id"
          params={{ id: t.id }}
          className="truncate font-display text-xl leading-tight uppercase outline-none hover:underline focus-visible:ring-4 focus-visible:ring-ring/60"
        >
          {t.name}
        </Link>
        {!finished && (
          <p className="text-xs font-bold text-muted-foreground">
            {t.format === 'arena'
              ? i18n._(FORMAT_HELP.arena.summary)
              : i18n._(
                  msg`Everyone plays everyone once. ${plural(playerCount, { one: '# player', other: '# players' })}, ${plural(rounds, { one: '# round', other: '# rounds' })}.`,
                )}
          </p>
        )}
        {finished ? (
          <MiniPodium players={t.podium} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {t.format === 'arena' && live && t.endsAt ? <Countdown to={t.endsAt} /> : <span />}
            <Players players={t.players} count={t.playerCount} />
          </div>
        )}
        <div className="mt-auto">
          {canJoin ? (
            <Button className="w-full" disabled={join.isPending} onClick={() => join.mutate({ id: t.id })}>
              <Trans>Join the arena</Trans>
            </Button>
          ) : (
            <Button asChild variant="secondary" className="w-full">
              <Link to="/tournaments/$id" params={{ id: t.id }}>
                {finished ? <Trans>See results</Trans> : joined ? <Trans>You're in. Open</Trans> : <Trans>Watch</Trans>}
              </Link>
            </Button>
          )}
        </div>
      </Panel>
    </motion.div>
  );
}

function StatusTag({ t }: { t: TournamentSummary }) {
  const { i18n } = useLingui();
  const now = useNow(1000);
  const { round, totalRounds } = t;
  if (t.status === 'running' || t.status === 'finishing')
    return (
      <span className="arcade-label flex items-center gap-1.5 text-xs text-pink">
        <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-pink" />
        {t.format === 'roundRobin' ? i18n._(msg`Live · round ${round}/${totalRounds}`) : i18n._(msg`Live`)}
      </span>
    );
  if (t.status === 'waiting')
    return (
      <span className="arcade-label text-xs text-muted-foreground tabular-nums">
        {t.startsAt ? startTimeLabel(t.startsAt, now, i18n) : i18n._(msg`Soon`)}
      </span>
    );
  return (
    <span className="arcade-label text-xs text-muted-foreground">
      <Trans>Finished</Trans>
    </span>
  );
}

function Countdown({ to }: { to: number }) {
  const { t } = useLingui();
  const now = useNow(1000);
  return (
    <span role="timer" aria-label={t`Time left`} className="font-display text-4xl leading-none tabular-nums">
      {formatCountdown(to - now)}
    </span>
  );
}

function Players({ players, count }: { players: TournamentSummary['players']; count: number }) {
  if (count === 0)
    return (
      <span className="text-sm font-bold text-muted-foreground">
        <Trans>Nobody yet</Trans>
      </span>
    );
  const shown = players.slice(0, 4);
  return (
    <span className="flex items-center gap-1">
      {shown.map((p) => (
        <UserAvatar key={p.id} user={p} size="xs" />
      ))}
      {count > shown.length && <span className="pl-1 text-sm font-black text-muted-foreground">+{count - shown.length}</span>}
    </span>
  );
}

const PODIUM = [
  { place: 2, height: 'h-16', color: 'bg-star' },
  { place: 1, height: 'h-22', color: 'bg-primary' },
  { place: 3, height: 'h-12', color: 'bg-accent' },
];

/** Top three on little steps, the winner in the middle. */
function MiniPodium({ players }: { players: TournamentSummary['podium'] }) {
  const { t } = useLingui();
  if (players.length === 0)
    return (
      <span className="text-sm font-bold text-muted-foreground">
        <Trans>No games were played.</Trans>
      </span>
    );
  const winner = players[0]!.name;
  return (
    <div className="flex items-end justify-center gap-2 pt-1" role="img" aria-label={t`Winner: ${winner}`}>
      {PODIUM.map((step) => {
        const user = players[step.place - 1];
        return (
          <div key={step.place} className="flex w-16 flex-col items-center gap-1.5">
            {user ? <UserAvatar user={user} size="xs" /> : <span className="size-6" />}
            <span
              className={cn(
                'grid w-full place-items-start justify-center rounded-t-[10px] border-3 border-ink pt-1 font-display text-xl text-ink',
                step.height,
                user ? step.color : 'bg-muted',
              )}
            >
              {step.place}
            </span>
          </div>
        );
      })}
    </div>
  );
}
