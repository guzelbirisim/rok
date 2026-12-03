import type { SessionSummary } from '@chessdc/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRightIcon, CrownIcon, UserPlusIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { SectionHeader } from '@/ui/kit/SectionHeader';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';
import { useOpenSession } from '../session/openSession';

/** Tables waiting for players, each with its seats as a little grid. */
export function TableList({ tables }: { tables: SessionSummary[] }) {
  if (tables.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        title="Open tables"
        illustration="people"
        action={
          <InfoHint title="Tables" side="left">
            Games waiting for players. Tap Sit down to take a free seat; the host starts once everyone is ready.
          </InfoHint>
        }
      />
      {tables.map((t) => (
        <TableCard key={t.id} table={t} />
      ))}
    </section>
  );
}

function TableCard({ table }: { table: SessionSummary }) {
  const trpc = useTRPC();
  const openSession = useOpenSession();
  const me = useUser();
  const ui = modeInfo(table.mode);
  const open = () => openSession(table.id);
  const sit = useMutation(trpc.sessions.sit.mutationOptions({ onSuccess: open, onError: (err) => toast.error(errorMessage(err)) }));
  const seated = table.seats.some((s) => s.user?.id === me.id);
  const free = table.seats.find((s) => !s.user);
  const taken = table.seats.filter((s) => s.user).length;

  return (
    <motion.div
      layout
      initial={{ y: 10, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      style={tintStyle(ui.tint)}
      className="flex flex-col gap-3 rounded-3xl bg-[linear-gradient(120deg,color-mix(in_oklab,var(--tint)_30%,var(--card))_0%,var(--card)_70%)] p-3 shadow-soft"
    >
      <div className="flex items-center gap-2">
        <Illustration name={ui.illustration} className="size-9" />
        <span className="font-display text-lg font-semibold">{ui.label}</span>
        <span className="font-display text-sm font-semibold text-(--tint)">{describeSetup(table)}</span>
        <span className="ml-auto rounded-full bg-black/25 px-2.5 py-0.5 font-display text-xs font-semibold">
          {taken}/{table.seats.length}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {table.seats.map((s) => (
          <div key={s.id} className="flex flex-col items-center gap-1">
            {s.user ? (
              <span className="relative">
                <UserAvatar user={s.user} size="md" />
                {table.hostId === s.user.id && (
                  <CrownIcon className="absolute -top-2 -right-1 size-4 text-candy-yellow" aria-label="Host" />
                )}
              </span>
            ) : (
              <span className="grid size-10 place-items-center rounded-full border-2 border-dashed border-(--tint)/60 text-(--tint)">
                <UserPlusIcon className="size-4" />
              </span>
            )}
            <span className="w-full truncate text-center text-xs font-semibold text-muted-foreground">{s.user?.name ?? s.label}</span>
          </div>
        ))}
      </div>
      {seated ? (
        <Button asChild size="sm" variant="secondary">
          <Link to="/s/$id" params={{ id: table.id }}>
            <ArrowRightIcon /> Back to my table
          </Link>
        </Button>
      ) : (
        <Button size="sm" disabled={!free || sit.isPending} onClick={() => free && sit.mutate({ id: table.id, seatId: free.id })}>
          <UserPlusIcon /> {free ? 'Sit down' : 'Full'}
        </Button>
      )}
    </motion.div>
  );
}
