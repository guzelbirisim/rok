import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { SessionSummary } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';
import { useOpenSession } from '../session/openSession';
import { seatsLeftText } from './people';
import { ShowMore, useShown } from './ShowMore';

/** Tables waiting for players: who opened it, what it is, how many seats are left, and Join. 5 at first; `total` counts every table. */
export function TableList({ tables, total }: { tables: SessionSummary[]; total: number }) {
  const { limit, more } = useShown(5);
  if (tables.length === 0) return null;
  const shown = tables.slice(0, limit);
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        <Trans>Open tables</Trans>
        <Chip>{total}</Chip>
        <InfoHint title={msg`Tables`} side="left">
          <Trans>Games waiting for players. Tap Join to take a free seat; the host starts once everyone is ready.</Trans>
        </InfoHint>
      </h2>
      {shown.map((t) => (
        <TableRow key={t.id} table={t} />
      ))}
      <ShowMore shown={shown.length} listed={tables.length} total={total} onMore={more} />
    </Panel>
  );
}

function TableRow({ table }: { table: SessionSummary }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const openSession = useOpenSession();
  const me = useUser();
  const ui = modeInfo(table.mode);
  const open = () => openSession(table.id);
  const sit = useMutation(trpc.sessions.sit.mutationOptions({ onSuccess: open, onError: (err) => toast.error(errorMessage(err)) }));
  const seated = table.seats.some((s) => s.user?.id === me.id);
  const free = table.seats.find((s) => !s.user);
  const host = table.seats.find((s) => s.user?.id === table.hostId)?.user ?? table.seats.find((s) => s.user)?.user;

  return (
    <div style={tintStyle(ui.tint)} className="flex min-w-0 items-center gap-3">
      {host && <UserAvatar user={host} size="md" />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="line-clamp-2 font-bold">
          {t(ui.label)} <span className="text-(--tint)">{t(describeSetup(table))}</span>
        </span>
        <span className="line-clamp-2 text-xs font-bold text-muted-foreground">
          {host ? `${host.id === me.id ? t`you` : host.name} · ` : ''}
          {t(seatsLeftText(table))}
        </span>
      </span>
      {seated ? (
        <Button asChild size="sm" variant="secondary">
          <Link to="/s/$id" params={{ id: table.id }}>
            <Trans>Open</Trans>
          </Link>
        </Button>
      ) : (
        <Button
          size="sm"
          variant="accent"
          disabled={!free || sit.isPending}
          onClick={() => free && sit.mutate({ id: table.id, seatId: free.id })}
        >
          {free ? <Trans>Join</Trans> : <Trans>Full</Trans>}
        </Button>
      )}
    </div>
  );
}
