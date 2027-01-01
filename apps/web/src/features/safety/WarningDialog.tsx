import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { PlayerWarning, ReportReason } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog';
import { Illustration } from '@/ui/kit/Illustration';

/** What was reported, and what to do instead. */
const ADVICE: Record<ReportReason, MessageDescriptor> = {
  engine: msg`It looked like a chess engine or someone else helped you in a game. Please play your own moves against other people.`,
  stalling: msg`You let the clock run instead of playing. If a game is lost, resign and start a new one.`,
  quitting: msg`You left games before they were over. Please finish or resign, so nobody sits there waiting.`,
  losing: msg`It looked like you lost games on purpose. Please play to win, so ratings stay fair for everyone.`,
  name: msg`Your name or picture bothers other players. Please change it on Discord.`,
};

/** A maintainer's friendly word. It stays until they say they read it, and comes back on the next visit otherwise. */
export function WarningDialog({ warning }: { warning: PlayerWarning }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const seen = useMutation(trpc.safety.seenWarning.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  return (
    <Dialog open={!seen.isSuccess}>
      <DialogContent showClose={false} onInteractOutside={(e) => e.preventDefault()} className="items-center text-center">
        <Illustration name="wavingHand" className="size-16" />
        <DialogTitle className="arcade-title text-2xl">
          <Trans>A friendly reminder</Trans>
        </DialogTitle>
        <DialogDescription className="text-sm font-bold text-foreground">{t(ADVICE[warning.reason])}</DialogDescription>
        <p className="text-sm font-semibold text-muted-foreground">
          <Trans>Nothing else happens now. If it goes on, you may not be able to play strangers for a while.</Trans>
        </p>
        <Button className="w-full" disabled={seen.isPending} onClick={() => seen.mutate({ id: warning.id })}>
          <Trans>Got it</Trans>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
