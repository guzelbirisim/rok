import { Trans, useLingui } from '@lingui/react/macro';
import type { PublicUser } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BanIcon, EllipsisVerticalIcon, FlagIcon, UserRoundIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button, type ButtonProps } from '@/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/ui/dropdown-menu';
import { HrefLink } from '@/ui/kit/HrefLink';
import { ReportDialog } from './ReportDialog';

/** Block or unblock someone, with what it did as a toast. */
export function useBlock(onDone?: () => void) {
  const trpc = useTRPC();
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: trpc.safety.blocked.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.friends.board.queryKey() });
    onDone?.();
  };
  const block = useMutation(trpc.safety.block.mutationOptions({ onSuccess: refresh, onError }));
  const unblock = useMutation(trpc.safety.unblock.mutationOptions({ onSuccess: refresh, onError }));
  return {
    pending: block.isPending || unblock.isPending,
    refresh,
    block: ({ id, name }: PublicUser) =>
      block.mutate({ userId: id }, { onSuccess: () => toast(t`You won't be paired with ${name} again. Undo it in Settings.`) }),
    unblock: ({ id, name }: PublicUser) => unblock.mutate({ userId: id }, { onSuccess: () => toast(t`${name} is unblocked.`) }),
  };
}

/** The "⋮" beside another player: their profile, block, report. `gameId`: the game a report would be about. */
export function PlayerMenu({
  user,
  gameId = null,
  onBlocked,
  profile = true,
  size = 'icon-sm',
  variant = 'ghost',
}: {
  user: PublicUser;
  gameId?: string | null;
  onBlocked?: () => void;
  /** Off on the player's own profile page. */
  profile?: boolean;
} & Pick<ButtonProps, 'size' | 'variant'>) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const blocked = useQuery({ ...trpc.safety.blocked.queryOptions(), enabled: open });
  const { block, unblock, refresh, pending } = useBlock(onBlocked);
  const isBlocked = blocked.data?.some((u) => u.id === user.id) ?? false;
  const { name } = user;
  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button variant={variant} size={size} aria-label={t`More about ${name}`}>
            <EllipsisVerticalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {profile && (
            <DropdownMenuItem asChild>
              <HrefLink href={`/u/${user.id}`}>
                <UserRoundIcon /> <Trans>Profile</Trans>
              </HrefLink>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={pending || blocked.isPending} onSelect={() => (isBlocked ? unblock(user) : block(user))}>
            <BanIcon /> {isBlocked ? <Trans>Unblock</Trans> : <Trans>Block</Trans>}
          </DropdownMenuItem>
          <DropdownMenuItem variant="danger" onSelect={() => setReporting(true)}>
            <FlagIcon /> <Trans>Report</Trans>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {reporting && <ReportDialog user={user} gameId={gameId} onClose={() => setReporting(false)} onBlocked={refresh} />}
    </>
  );
}
