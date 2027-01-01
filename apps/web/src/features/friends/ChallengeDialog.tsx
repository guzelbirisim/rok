import { Trans, useLingui } from '@lingui/react/macro';
import type { PublicUser } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { SwordsIcon } from 'lucide-react';
import { Suspense } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { SetupFormFor } from '../modes/registry';
import { configFor, currentSetup, useSetup } from '../play/setupStore';

/** Challenge someone who isn't in your room: pick the Classic settings and send. They get a pop-up wherever they are. */
export function ChallengeDialog({ user, onClose }: { user: PublicUser; onClose: () => void }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const { configs, setConfig } = useSetup();
  const { name } = user;
  const send = useMutation(
    trpc.friends.invite.mutationOptions({
      onSuccess: () => {
        playSound('click');
        track('friends', { action: 'challenged' });
        toast.success(t`Challenge sent to ${name}`);
        onClose();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <UserAvatar user={user} size="lg" connection="online" />
          <DialogTitle>
            <Trans>Challenge {name}</Trans>
          </DialogTitle>
          <DialogDescription className="text-sm font-semibold">
            <Trans>Classic chess, one against one. It works from any server and the website.</Trans>
          </DialogDescription>
        </DialogHeader>
        <Suspense fallback={<Skeleton className="h-40" />}>
          <SetupFormFor mode="standard" value={configFor(configs, 'standard')} onChange={(config) => setConfig('standard', config)} />
        </Suspense>
        <Button size="lg" disabled={send.isPending} onClick={() => send.mutate({ to: user.id, setup: currentSetup('standard') })}>
          <SwordsIcon /> <Trans>Send challenge</Trans>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
