import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { TournamentSummary } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { LogInIcon } from 'lucide-react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { AvatarStack } from '@/ui/kit/AvatarStack';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { useHub, useServerNow } from '../hub/HubProvider';
import { ReminderBell } from '../hub/ReminderBell';
import { describeTimeControl } from '../modes/shared/timeControl';
import { formatCountdown, startTimeLabel } from './format';

/** The daily Open Arena: when it starts (or how long it goes on), who's in, and one tap to join. */
export function OpenArenaCard() {
  const { hub } = useHub();
  if (!hub) return <Skeleton className="h-48 rounded-[18px]" />;
  return hub.arena && <Card arena={hub.arena} suspended={hub.suspension !== null} />;
}

function Card({ arena, suspended }: { arena: TournamentSummary; suspended: boolean }) {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const navigate = useNavigate();
  const now = useServerNow();
  const live = arena.status !== 'waiting';
  const open = () => void navigate({ to: '/tournaments/$id', params: { id: arena.id } });
  const join = useMutation(
    trpc.tournaments.join.mutationOptions({
      onSuccess: () => {
        toast.success(t`You're in!`);
        // Before it starts there's nothing to look at yet: your first game opens by itself.
        if (live) open();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  const clock = t(describeTimeControl(arena.timeControl));
  const count = arena.playerCount;
  const until = (arena.startsAt ?? 0) - now;
  return (
    <Panel glow={live ? 'pink' : undefined} className="flex h-full min-w-0 flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-pink">
        {live && <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-pink" />}
        <Link to="/tournaments/$id" params={{ id: arena.id }} className="hover:underline">
          <Trans>Open Arena</Trans>
        </Link>
        <InfoHint title={msg`Open Arena`}>
          <p>
            <Trans>
              One hour, every day, for everyone on Rok. You play one rated game after another against whoever is free; wins score points and
              the most points win. Join any time until it ends.
            </Trans>
          </p>
          <p className="mt-2">
            <Trans>
              Make your first move within 30 seconds. Otherwise the game is called off and you're paused until you tap Resume in the arena.
            </Trans>
          </p>
          <p className="mt-2">
            <Trans>
              Do you run a Discord server that added Rok? Type <code>/arena-results</code> in a channel to get the results there every day.
            </Trans>
          </p>
        </InfoHint>
        <span className="ml-auto">
          <ReminderBell kind="arena" />
        </span>
      </h2>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col">
          <span className="text-xs font-bold text-muted-foreground">
            {live ? <Trans>Time left</Trans> : until <= 3_600_000 ? <Trans>Starts in</Trans> : <Trans>Starts</Trans>} · {clock}
          </span>
          <span role="timer" className="font-display text-3xl leading-tight tabular-nums">
            {live
              ? formatCountdown((arena.endsAt ?? now) - now)
              : until <= 3_600_000
                ? formatCountdown(until)
                : startTimeLabel(arena.startsAt ?? now, now, i18n)}
          </span>
        </div>
        {count > 0 ? (
          <span className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
            <AvatarStack users={arena.players} total={count} max={4} size="xs" />
            {t`${plural(count, { one: '# is in', other: '# are in' })}`}
          </span>
        ) : (
          <span className="text-xs font-bold text-muted-foreground">
            <Trans>Be the first in</Trans>
          </span>
        )}
      </div>
      <div className="mt-auto flex flex-col gap-2">
        {arena.joined ? (
          <Button variant="secondary" onClick={open}>
            <Trans>You're in. Open</Trans>
          </Button>
        ) : (
          <Button
            variant="accent"
            disabled={suspended || join.isPending || arena.status === 'finishing'}
            onClick={() => join.mutate({ id: arena.id })}
          >
            <LogInIcon /> <Trans>Join the arena</Trans>
          </Button>
        )}
        {arena.joined && !live && (
          <p className="text-center text-xs font-semibold text-muted-foreground">
            <Trans>Keep Rok open then, and your first game starts by itself.</Trans>
          </p>
        )}
      </div>
    </Panel>
  );
}
