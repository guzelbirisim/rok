import { useLingui } from '@lingui/react/macro';
import type { ReminderKind } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellIcon, BellRingIcon } from 'lucide-react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';

/** One of the Discord messages you can ask for. Kept on the server, which sends a first one to check it works. */
export function useReminder(kind: ReminderKind) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const reminders = useQuery(trpc.hub.reminders.queryOptions());
  const change = useMutation(
    trpc.hub.setReminder.mutationOptions({
      onSuccess: (now) => {
        queryClient.setQueryData(trpc.hub.reminders.queryKey(), now);
        const on = now[kind];
        if (kind === 'arena') toast.success(on ? t`Rok will message you on Discord before each Open Arena.` : t`Arena reminders are off.`);
        else toast.success(on ? t`Rok will message you on Discord when someone near your rating is looking.` : t`Opponent alerts are off.`);
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  return {
    on: change.isPending ? change.variables.on : (reminders.data?.[kind] ?? false),
    pending: !reminders.isSuccess || change.isPending,
    set: (on: boolean) => change.mutate({ kind, on }),
  };
}

/** A bell in a card's title row that turns one of them on or off. */
export function ReminderBell({ kind }: { kind: ReminderKind }) {
  const { t } = useLingui();
  const { on, set, pending } = useReminder(kind);
  const label = kind === 'arena' ? t`Remind me on Discord` : t`Message me on Discord when someone is looking`;
  return (
    <Button
      variant={on ? 'accent' : 'quiet'}
      size="icon-sm"
      aria-pressed={on}
      aria-label={label}
      title={label}
      disabled={pending}
      onClick={() => set(!on)}
    >
      {on ? <BellRingIcon /> : <BellIcon />}
    </Button>
  );
}
