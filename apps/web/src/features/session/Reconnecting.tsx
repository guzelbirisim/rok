import { Trans } from '@lingui/react/macro';
import type { SessionView } from '@rok/shared';
import { RefreshCwIcon, WifiIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { reconnectNow, useConnectionState } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useServerStatus } from '@/stores/serverStatus';
import { Button } from '@/ui/button';
import { Clock } from '@/ui/kit/Clock';
import { Panel } from '@/ui/kit/Panel';
import { LOW_MS, useSeatClock } from './Seat';

/** A blip shorter than this (a socket swap) shouldn't flash an overlay over the board. */
const SHOW_AFTER_MS = 800;

/** True once `on` has stayed true for `ms`. */
function useHeld(on: boolean, ms: number): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!on) {
      setHeld(false);
      return;
    }
    const timer = setTimeout(() => setHeld(true), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return held;
}

/**
 * Over the game while the realtime socket is down and retrying: the game lives on the server, but the
 * player's clock keeps running, so say so and show it. The socket reconnects by itself; "Try now"
 * tries at once instead of waiting. It never reloads: while the server is down a reload would get no page at all.
 * A restart for an update gets the shell's calm "Rok is updating" instead, since the clocks are paused then.
 */
export function ReconnectingOverlay({ session, compact = false }: { session: SessionView; compact?: boolean }) {
  const updating = useServerStatus((s) => s.updating);
  const show = useHeld(useConnectionState() === 'reconnecting' && !updating, SHOW_AFTER_MS);
  if (!show) return null;
  const mine = session.status === 'active' ? session.seats.find((s) => session.yourSeats.includes(s.id)) : undefined;
  return (
    <div
      role="alertdialog"
      aria-labelledby="reconnecting-title"
      className={cn(
        'fade-in-0 fixed inset-x-0 bottom-0 z-40 grid animate-in place-items-center bg-background/70 p-4 backdrop-blur-[2px]',
        compact ? 'top-0 p-2' : 'top-(--shell-top)',
      )}
    >
      <Panel
        glow="orange"
        className={cn('flex w-full flex-col items-center text-center', compact ? 'max-w-xs gap-1.5 p-3' : 'max-w-xl gap-3 p-6 sm:p-8')}
      >
        {!compact && <WifiIcon className="size-12 animate-pulse text-warning" strokeWidth={2.5} aria-hidden />}
        <h2 id="reconnecting-title" className={cn('arcade-title', compact ? 'text-lg' : 'text-3xl sm:text-4xl')}>
          <Trans>Reconnecting…</Trans>
        </h2>
        {!compact && (
          <p className="max-w-md font-semibold text-muted-foreground">
            {mine && session.clocks?.[mine.clock]?.running ? (
              <Trans>
                Your connection dropped. The game is safe on the server, but{' '}
                <span className="text-foreground">your clock is still running</span>.
              </Trans>
            ) : (
              <Trans>Your connection dropped. The game is safe on the server.</Trans>
            )}
          </p>
        )}
        {mine && <YourClock seatId={mine.id} />}
        {!compact && (
          <Button variant="secondary" className="mt-1" onClick={reconnectNow}>
            <RefreshCwIcon /> <Trans>Try now</Trans>
          </Button>
        )}
      </Panel>
    </div>
  );
}

function YourClock({ seatId }: { seatId: string }) {
  const clock = useSeatClock(seatId);
  if (!clock) return null;
  return (
    <span className="flex items-center gap-3">
      <span className="arcade-label text-sm text-muted-foreground">
        <Trans>Your clock</Trans>
      </span>
      <Clock
        ms={clock.ms}
        running={clock.running}
        since={clock.since}
        lowMs={LOW_MS}
        className="bg-warning text-ink data-running:bg-warning data-running:text-ink [&>svg]:hidden"
      />
    </span>
  );
}
