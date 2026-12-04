import type { SessionSummary } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';
import { useOpenSession } from '../session/openSession';
import { seatsLeftText } from './people';

/** Tables waiting for players: who opened it, what it is, how many seats are left, and Join. */
export function TableList({ tables }: { tables: SessionSummary[] }) {
  if (tables.length === 0) return null;
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        Open tables
        <InfoHint title="Tables" side="left">
          Games waiting for players. Tap Join to take a free seat; the host starts once everyone is ready.
        </InfoHint>
      </h2>
      {tables.map((t) => (
        <TableRow key={t.id} table={t} />
      ))}
    </Panel>
  );
}

function TableRow({ table }: { table: SessionSummary }) {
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
    <motion.div
      layout
      initial={{ y: 8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      style={tintStyle(ui.tint)}
      className="flex min-w-0 items-center gap-3"
    >
      {host && <UserAvatar user={host} size="md" />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-bold">
          {ui.label} <span className="text-(--tint)">{describeSetup(table)}</span>
        </span>
        <span className="truncate text-xs font-bold text-muted-foreground">
          {host ? `${host.id === me.id ? 'you' : host.name} · ` : ''}
          {seatsLeftText(table)}
        </span>
      </span>
      {seated ? (
        <Button asChild size="sm" variant="secondary">
          <Link to="/s/$id" params={{ id: table.id }}>
            Open
          </Link>
        </Button>
      ) : (
        <Button
          size="sm"
          variant="accent"
          disabled={!free || sit.isPending}
          onClick={() => free && sit.mutate({ id: table.id, seatId: free.id })}
        >
          {free ? 'Join' : 'Full'}
        </Button>
      )}
    </motion.div>
  );
}
