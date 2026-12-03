import type { TournamentSummary } from '@chessdc/shared';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon, PlusIcon, TimerIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { AvatarStack } from '@/ui/kit/AvatarStack';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Illustration } from '@/ui/kit/Illustration';
import { SectionHeader } from '@/ui/kit/SectionHeader';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { useNow } from '../daily/useNow';
import { describeTimeControl } from '../modes/shared/timeControl';
import { RoomGate } from '../play/RoomGate';
import { RoomError } from '../room/RoomError';
import { useRoom } from '../room/RoomProvider';
import { CreateTournament } from './CreateTournament';
import { FORMAT_ART, FORMAT_LABEL, formatCountdown, STATUS_LABEL } from './format';
import { useRoomSearch } from './webRoom';

/** /tournaments: what's on in this room, and a big button to host one. `room`: a website room code from the URL. */
export function TournamentsPage({ room }: { room?: string }) {
  const { ref, snapshot, status } = useRoom();
  useRoomSearch(room);
  if (!ref) return <RoomGate />;
  if (!snapshot) {
    if (status === 'error') return <RoomError className="mt-10" />;
    return (
      <div className="flex flex-col gap-5 pt-2">
        <Skeleton className="h-16" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    );
  }
  const list = snapshot.sections.tournaments ?? [];
  const active = list.filter((t) => t.status !== 'finished');
  const recent = list.filter((t) => t.status === 'finished');
  const create = (
    <CreateTournament
      room={ref}
      members={snapshot.members}
      trigger={
        <Button size="lg">
          <PlusIcon /> New tournament
        </Button>
      }
    />
  );

  return (
    <div className="flex flex-col gap-6 pt-2" style={tintStyle('tournament')}>
      <header className="flex flex-wrap items-center gap-3">
        <Illustration name="trophy" className="size-14 animate-float" />
        <div className="flex flex-col">
          <h1 className="font-display text-3xl font-semibold">Tournaments</h1>
          <span className="text-sm font-semibold text-muted-foreground">Arenas and round robins with this room</span>
        </div>
        {list.length > 0 && <span className="ml-auto">{create}</span>}
      </header>
      {list.length === 0 ? (
        <EmptyState illustration="trophy" title="No tournaments yet" description="Host one and see who comes out on top." action={create} />
      ) : (
        <>
          {active.length > 0 && (
            <section className="flex flex-col gap-3">
              <SectionHeader title="Happening now" illustration="fire" />
              <div className="grid gap-3 md:grid-cols-2">
                {active.map((t) => (
                  <TournamentCard key={t.id} t={t} />
                ))}
              </div>
            </section>
          )}
          {recent.length > 0 && (
            <section className="flex flex-col gap-3">
              <SectionHeader title="Recently" illustration="crown" />
              <div className="grid gap-3 md:grid-cols-2">
                {recent.map((t) => (
                  <TournamentCard key={t.id} t={t} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function TournamentCard({ t }: { t: TournamentSummary }) {
  const me = useUser();
  const joined = t.players.some((p) => p.id === me.id);
  return (
    <motion.div layout initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
      <Link
        to="/tournaments/$id"
        params={{ id: t.id }}
        className="group press-3d flex items-center gap-3 rounded-3xl bg-card p-3 shadow-soft outline-none [--press-depth:4px] [--press-edge:var(--surface-3)] focus-visible:ring-4 focus-visible:ring-ring/60"
      >
        <Illustration
          name={t.status === 'finished' ? 'trophy' : FORMAT_ART[t.format]}
          className="size-12 shrink-0 transition-transform group-hover:scale-110"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-display text-lg leading-tight font-semibold">{t.name}</span>
            {joined && t.status !== 'finished' && (
              <span className="shrink-0 rounded-full bg-primary/20 px-2 py-0.5 text-xs font-semibold text-primary">You're in</span>
            )}
          </span>
          <span className="text-sm font-semibold text-muted-foreground">
            {FORMAT_LABEL[t.format]} · <span className="tabular-nums">{describeTimeControl(t.timeControl)}</span> · <When t={t} />
          </span>
          {t.status === 'finished' && t.podium.length > 0 ? (
            <span className="flex items-center gap-2">
              {t.podium.map((u, i) => (
                <span key={u.id} className="flex items-center gap-1 text-sm font-semibold">
                  <span className="font-display text-muted-foreground">{i + 1}</span>
                  <UserAvatar user={u} size="xs" />
                  {i === 0 && <span className="max-w-24 truncate">{u.name}</span>}
                </span>
              ))}
            </span>
          ) : (
            t.players.length > 0 && <AvatarStack users={t.players} max={6} size="xs" />
          )}
        </div>
        <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </Link>
    </motion.div>
  );
}

function When({ t }: { t: TournamentSummary }) {
  const now = useNow(1000);
  if (t.format === 'arena' && t.status === 'running' && t.endsAt) {
    return (
      <span className="inline-flex items-center gap-1 text-(--tint) tabular-nums">
        <TimerIcon className="size-3.5" /> {formatCountdown(t.endsAt - now)}
      </span>
    );
  }
  if (t.status === 'waiting' && t.startsAt) return <span className="tabular-nums">Starts in {formatCountdown(t.startsAt - now)}</span>;
  if (t.format === 'roundRobin' && t.status === 'running')
    return (
      <span>
        Round {t.round}/{t.totalRounds}
      </span>
    );
  return <span>{STATUS_LABEL[t.status]}</span>;
}
