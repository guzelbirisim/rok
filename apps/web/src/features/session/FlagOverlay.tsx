import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation } from '@tanstack/react-query';
import { HourglassIcon, PlayIcon, TrophyIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { flagCopy, flagRole, secondsLeft } from './flagPending';
import { useSeatContext } from './Seat';

/** Seconds left to answer a pending flag, ticking on this device; null when nothing is pending. */
function useFlagCountdown(): number | null {
  const { session, receivedAt, offset } = useSeatContext();
  const deadlineAt = session.flagPending?.deadlineAt ?? null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadlineAt === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [deadlineAt]);
  return deadlineAt === null ? null : secondsLeft(deadlineAt, session.serverNow, receivedAt, offset, now);
}

/**
 * Drawn over the board (Board8's `overlay`) while a clock ran out and the game is paused: the winners
 * pick Keep playing or Take the win, everyone else sees who decides and the countdown. `compact` is
 * the picture-in-picture form: a "Paused" chip and small labelled buttons.
 */
export function FlagOverlay({ compact = false }: { compact?: boolean }) {
  const { t, i18n } = useLingui();
  const { session } = useSeatContext();
  const seconds = useFlagCountdown();
  const trpc = useTRPC();
  const decide = useMutation(trpc.sessions.decideFlag.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const role = flagRole(session);
  if (!role || seconds === null || session.status !== 'active') return null;
  const answer = (keep: boolean) => {
    track('keep_playing', { choice: keep ? 'keep' : 'take', timeout: false });
    decide.mutate({ id: session.id, keep });
  };

  if (compact) {
    return (
      <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-ink/60 p-1">
        <Chip tint="warning">
          <HourglassIcon className="size-3.5" aria-hidden /> <Trans>Paused {seconds}s</Trans>
        </Chip>
        {role === 'decide' && (
          <div className="flex gap-1.5">
            <Button size="sm" className="px-2" disabled={decide.isPending} onClick={() => answer(true)}>
              <PlayIcon aria-hidden /> <Trans>Keep</Trans>
            </Button>
            <Button size="sm" variant="secondary" className="px-2" disabled={decide.isPending} onClick={() => answer(false)}>
              <TrophyIcon aria-hidden /> <Trans>Win</Trans>
            </Button>
          </div>
        )}
      </div>
    );
  }

  const { title, text } = flagCopy(session, role, i18n);
  return (
    // Square like the board: width queries fit the panel to the board, down to the ~180px boards of short phones.
    <div className="@container absolute inset-0 z-30 flex items-center justify-center bg-ink/55 p-[4%]">
      <Panel
        role="alertdialog"
        aria-label={title}
        className="flex w-full max-w-80 flex-col items-center gap-2 p-3 text-center animate-in fade-in-0 zoom-in-95 @max-[15rem]:gap-1.5 @max-[15rem]:rounded-xl @max-[15rem]:p-2 @min-[18rem]:gap-3 @min-[18rem]:p-4"
      >
        <span className="flex items-center gap-2">
          <Illustration name="hourglass" className="hidden size-9 @min-[18rem]:block" />
          <Chip tint="warning" role="timer" aria-label={t`${seconds} seconds left`}>
            {seconds}s
          </Chip>
        </span>
        <h2 className="font-display text-lg leading-tight @max-[15rem]:font-sans @max-[15rem]:text-sm @max-[15rem]:font-extrabold @min-[22rem]:text-xl">
          {title}
        </h2>
        <p className="text-sm font-semibold text-muted-foreground @max-[15rem]:hidden">{text}</p>
        {role === 'decide' && (
          <div className="flex w-full flex-col gap-y-4 pt-1 @max-[15rem]:gap-y-3 @max-[15rem]:pt-0">
            <Button
              size="lg"
              className="w-full @max-[18rem]:h-12 @max-[18rem]:text-lg @max-[15rem]:h-9! @max-[15rem]:px-2 @max-[15rem]:text-sm!"
              disabled={decide.isPending}
              onClick={() => answer(true)}
            >
              <PlayIcon aria-hidden />{' '}
              <span className="@max-[15rem]:hidden">
                <Trans>Keep playing</Trans>
              </span>
              <span className="hidden @max-[15rem]:inline">
                <Trans>Play on</Trans>
              </span>
            </Button>
            <Button
              variant="secondary"
              className="w-full @max-[15rem]:h-8 @max-[15rem]:px-2 @max-[15rem]:text-xs"
              disabled={decide.isPending}
              onClick={() => answer(false)}
            >
              <TrophyIcon aria-hidden /> <Trans>Take the win</Trans>
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}
