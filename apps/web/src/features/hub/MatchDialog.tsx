import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { MATCH_CONFIRM_MS, type MatchOffer, type PublicUser, type RatingValue } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { CheckIcon } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog';
import { Meter } from '@/ui/kit/Meter';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { ratingText } from '../rating/ratingText';
import { TierBadge } from '../rating/TierBadge';
import { useServerNow } from './HubProvider';
import { useSearchActions } from './useSearch';

/**
 * "Opponent found": who they are and a Ready button, over any screen. Both have to answer before the time runs
 * out, so nobody starts against an empty chair.
 */
export function MatchDialog({ offer }: { offer: MatchOffer }) {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const me = useUser();
  const compact = useIsCompact();
  const now = useServerNow(200);
  const { stop, pending } = useSearchActions();
  const ready = useMutation(trpc.hub.ready.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const left = Math.max(0, offer.deadlineAt - now);
  const seconds = Math.ceil(left / 1000);
  const { time } = offer;

  useEffect(() => {
    playSound('notify');
    // A hidden tab can't show the dialog, but its title can.
    const base = document.title;
    document.title = `${i18n._(msg`Opponent found!`)} · ${base}`;
    return () => {
      document.title = base;
    };
  }, [i18n]);

  const answer = () => {
    track('find_opponent', { action: 'ready' });
    ready.mutate({ offerId: offer.id });
  };
  return (
    <Dialog open>
      <DialogContent
        showClose={false}
        // Leaving it is a decision for the other player too, so only its buttons close it.
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        className={cn('items-center text-center', compact && 'max-h-dvh gap-2 p-3')}
      >
        <DialogTitle className={cn('arcade-title', compact ? 'text-lg' : 'text-2xl sm:text-3xl')}>
          <Trans>Opponent found!</Trans>
        </DialogTitle>
        <DialogDescription className={cn('text-sm font-bold', compact && 'sr-only')}>
          <Trans>Classic {time}, rated</Trans>
        </DialogDescription>
        <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <Side user={me} rating={offer.rating} ready={offer.youReady} compact={compact} />
          <span className="font-display text-xl text-muted-foreground" aria-hidden>
            <Trans>vs</Trans>
          </span>
          <Side user={offer.opponent} rating={offer.opponentRating} ready={offer.opponentReady} compact={compact} />
        </div>
        <Meter
          value={left}
          max={MATCH_CONFIRM_MS}
          size="sm"
          tint={seconds <= 5 ? 'warning' : 'primary'}
          label={t`${seconds} seconds left to answer`}
        />
        {offer.youReady ? (
          <p role="status" className="text-sm font-bold text-muted-foreground">
            <Trans>Waiting for them…</Trans>
          </p>
        ) : (
          <div className="flex w-full flex-col gap-3">
            <Button size={compact ? 'md' : 'lg'} disabled={ready.isPending} onClick={answer} autoFocus>
              <CheckIcon /> <Trans>I'm ready</Trans> <span className="tabular-nums opacity-70">{seconds}</span>
            </Button>
            {!compact && (
              <Button variant="quiet" size="sm" disabled={pending} onClick={stop}>
                <Trans>Not now</Trans>
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Side({ user, rating, ready, compact }: { user: PublicUser; rating: RatingValue; ready: boolean; compact: boolean }) {
  return (
    <span className="flex min-w-0 flex-col items-center gap-1">
      <span className="relative">
        <UserAvatar user={user} size={compact ? 'md' : 'xl'} />
        {ready && (
          <span className="absolute -right-1.5 -bottom-1.5 grid size-7 place-items-center rounded-full border-3 border-ink bg-primary text-ink">
            <CheckIcon className="size-4" strokeWidth={3.5} />
            <span className="sr-only">
              <Trans>Ready</Trans>
            </span>
          </span>
        )}
      </span>
      <span className="w-full truncate font-extrabold">{user.name}</span>
      {!compact && (
        <span className="flex items-center gap-1.5 text-sm font-bold text-muted-foreground tabular-nums">
          {ratingText(rating)} <TierBadge rating={rating} iconOnly />
        </span>
      )}
    </span>
  );
}
