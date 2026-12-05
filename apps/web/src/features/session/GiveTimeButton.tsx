import { useLingui } from '@lingui/react/macro';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Tip } from '@/ui/tooltip';

/** The server takes one gift per player this often; the button rests as long. */
const COOLDOWN_MS = 3_000;

/** "+30 s" beside the opponent's clock (or `children` as the label, in the wide screen's button column): a friendly gift of time. */
export function GiveTimeButton({ sessionId, className, children }: { sessionId: string; className?: string; children?: ReactNode }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const give = useMutation(trpc.sessions.giveTime.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (!resting) return;
    const timer = setTimeout(() => setResting(false), COOLDOWN_MS);
    return () => clearTimeout(timer);
  }, [resting]);
  return (
    <Tip label={t`Give them 30 more seconds`}>
      <Button
        size="icon-sm"
        variant="secondary"
        aria-label={t`Give your opponent 30 more seconds`}
        disabled={resting || give.isPending}
        onClick={() => {
          setResting(true);
          track('give_time', {});
          give.mutate({ id: sessionId });
        }}
        className={cn('w-auto shrink-0 px-2 text-xs whitespace-nowrap', className)}
      >
        {children ?? '+30 s'}
      </Button>
    </Tip>
  );
}
