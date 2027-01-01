import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { type PublicUser, REPORT_REASONS, type ReportReason } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { FlagIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { Switch } from '@/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';

/** What a report can be about: what the reporter picks, and the short name maintainers see. */
export const REASON_TEXT: Record<ReportReason, { pick: MessageDescriptor; short: MessageDescriptor }> = {
  engine: { pick: msg`Used a chess engine or got help`, short: msg`Engine help` },
  stalling: { pick: msg`Let the clock run instead of playing`, short: msg`Stalling` },
  quitting: { pick: msg`Keeps leaving games`, short: msg`Leaving games` },
  losing: { pick: msg`Lost on purpose`, short: msg`Losing on purpose` },
  name: { pick: msg`Offensive name or picture`, short: msg`Name or picture` },
};

/** Tell the maintainers about a player: one fixed reason, and a switch to also never meet them again. */
export function ReportDialog({
  user,
  gameId,
  onClose,
  onBlocked,
}: {
  user: PublicUser;
  gameId: string | null;
  onClose: () => void;
  onBlocked?: () => void;
}) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const blockId = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [block, setBlock] = useState(true);
  const { name } = user;
  const report = useMutation(
    trpc.safety.report.mutationOptions({
      onSuccess: () => {
        toast.success(t`Thanks. A person looks at every report.`);
        if (block) onBlocked?.();
        onClose();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <Trans>Report {name}</Trans>
          </DialogTitle>
          <DialogDescription className="text-sm font-semibold">
            <Trans>The people who run Rok look at it. {name} isn't told who reported them.</Trans>
          </DialogDescription>
        </DialogHeader>
        <ToggleGroup
          type="single"
          value={reason ?? ''}
          onValueChange={(v) => v && setReason(v as ReportReason)}
          aria-label={t`What happened?`}
          className="flex-col flex-nowrap gap-y-2.5"
        >
          {REPORT_REASONS.map((id) => (
            <ToggleGroupItem key={id} value={id} className="w-full justify-start text-left normal-case tracking-normal">
              {t(REASON_TEXT[id].pick)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="flex items-center gap-3">
          <label htmlFor={blockId} className="min-w-0 flex-1 cursor-pointer text-sm font-semibold">
            <Trans>Block them too, so you never get paired again</Trans>
          </label>
          <Switch id={blockId} checked={block} onCheckedChange={setBlock} />
        </div>
        <Button
          variant="danger"
          disabled={reason === null || report.isPending}
          onClick={() => reason && report.mutate({ userId: user.id, reason, gameId, block })}
        >
          <FlagIcon /> <Trans>Send report</Trans>
        </Button>
      </DialogContent>
    </Dialog>
  );
}
