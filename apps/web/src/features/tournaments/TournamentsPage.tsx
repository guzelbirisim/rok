import type { TournamentSummary } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { useNow } from '../daily/useNow';
import { describeTimeControl } from '../modes/shared/timeControl';
import { RoomGate } from '../play/RoomGate';
import { RoomError } from '../room/RoomError';
import { useRoom } from '../room/RoomProvider';
import { useRoomSearch } from '../room/useRoomSearch';
import { CreateTournament } from './CreateTournament';
import { FormatHowTo } from './FormatHowTo';
import { FORMAT_LABEL, formatCountdown, startTimeLabel } from './format';
import { FORMAT_HELP } from './howTo';

/** Live first, then upcoming, then finished. */
const STATUS_ORDER = { running: 0, finishing: 0, waiting: 1, finished: 2 } as const;

/** /tournaments: what's on in this room, and a big button to host one. `room`: a website room code from the URL. */
export function TournamentsPage({ room }: { room?: string }) {
  const { ref, snapshot, status } = useRoom();
  useRoomSearch(room, '/tournaments');
  if (!ref) return <RoomGate />;
  if (!snapshot) {
    if (status === 'error') return <RoomError className="mt-10" />;
    return (
      <div className="flex flex-col gap-5 pt-1">
        <Skeleton className="h-16" />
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
      members={snapshot.members}
      trigger={
        <Button size="lg">
          <PlusIcon /> Host one
        </Button>
      }
    />
  );

  return (
    <div className="flex flex-col gap-4 pt-1">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col">
          <span className="arcade-label text-sm text-accent">With this room</span>
          <h1 className="arcade-title text-3xl sm:text-4xl">Tournaments</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FormatHowTo format="arena" size="sm" />
          {list.length > 0 && create}
        </div>
      </header>
      {list.length === 0 ? (
        <EmptyState
          illustration="trophy"
          title="No tournaments yet"
          description="An Arena is a fast free-for-all; a Round robin has everyone play everyone. Host one and see who comes out on top."
          action={create}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((t) => (
            <TournamentCard key={t.id} t={t} />
          ))}
        </div>
      )}
    </div>
  );
}

const CHIP_TINT = { arena: 'green', roundRobin: 'sky' } as const;

function TournamentCard({ t }: { t: TournamentSummary }) {
  const me = useUser();
  const trpc = useTRPC();
  const navigate = useNavigate();
  const joined = t.players.some((p) => p.id === me.id);
  const finished = t.status === 'finished';
  const live = t.status === 'running' || t.status === 'finishing';
  const canJoin = t.format === 'arena' && (t.status === 'waiting' || t.status === 'running') && !joined;
  const open = () => void navigate({ to: '/tournaments/$id', params: { id: t.id } });
  const join = useMutation(
    trpc.tournaments.join.mutationOptions({
      onSuccess: () => {
        toast.success("You're in!");
        open();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );

  return (
    <motion.div layout initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      <Panel className="flex h-full min-h-60 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <Chip tint={finished ? 'orange' : CHIP_TINT[t.format]}>
            {FORMAT_LABEL[t.format]} · {describeTimeControl(t.timeControl)}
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
              ? FORMAT_HELP.arena.summary
              : `Everyone plays everyone once. ${t.players.length} players, ${t.totalRounds} ${t.totalRounds === 1 ? 'round' : 'rounds'}.`}
          </p>
        )}
        {finished ? (
          <MiniPodium players={t.podium} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {t.format === 'arena' && live && t.endsAt ? <Countdown to={t.endsAt} /> : <span />}
            <Players players={t.players} />
          </div>
        )}
        <div className="mt-auto">
          {canJoin ? (
            <Button className="w-full" disabled={join.isPending} onClick={() => join.mutate({ id: t.id })}>
              Join the arena
            </Button>
          ) : (
            <Button asChild variant="secondary" className="w-full">
              <Link to="/tournaments/$id" params={{ id: t.id }}>
                {finished ? 'See results' : joined ? "You're in. Open" : 'Watch'}
              </Link>
            </Button>
          )}
        </div>
      </Panel>
    </motion.div>
  );
}

function StatusTag({ t }: { t: TournamentSummary }) {
  const now = useNow(1000);
  if (t.status === 'running' || t.status === 'finishing')
    return (
      <span className="arcade-label flex items-center gap-1.5 text-xs text-pink">
        <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-pink" />
        {t.format === 'roundRobin' ? `Live · round ${t.round}/${t.totalRounds}` : 'Live'}
      </span>
    );
  if (t.status === 'waiting')
    return (
      <span className="arcade-label text-xs text-muted-foreground tabular-nums">
        {t.startsAt ? startTimeLabel(t.startsAt, now) : 'Soon'}
      </span>
    );
  return <span className="arcade-label text-xs text-muted-foreground">Finished</span>;
}

function Countdown({ to }: { to: number }) {
  const now = useNow(1000);
  return (
    <span role="timer" aria-label="Time left" className="font-display text-4xl leading-none tabular-nums">
      {formatCountdown(to - now)}
    </span>
  );
}

function Players({ players }: { players: TournamentSummary['players'] }) {
  if (players.length === 0) return <span className="text-sm font-bold text-muted-foreground">Nobody yet</span>;
  const shown = players.slice(0, 4);
  return (
    <span className="flex items-center gap-1">
      {shown.map((p) => (
        <UserAvatar key={p.id} user={p} size="xs" />
      ))}
      {players.length > shown.length && (
        <span className="pl-1 text-sm font-black text-muted-foreground">+{players.length - shown.length}</span>
      )}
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
  if (players.length === 0) return <span className="text-sm font-bold text-muted-foreground">No games were played.</span>;
  return (
    <div className="flex items-end justify-center gap-2 pt-1" role="img" aria-label={`Winner: ${players[0]!.name}`}>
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
