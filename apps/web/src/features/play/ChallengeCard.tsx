import { Trans, useLingui } from '@lingui/react/macro';
import type { ChallengeView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { CheckIcon, SwordsIcon, UsersIcon, XIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';
import { useOpenSession } from '../session/openSession';
import { ExpiryRing } from './ExpiryRing';
import { ShowMore, useShown } from './ShowMore';

/** Accept a challenge and jump into the game. Shared by the lobby and the global toasts. */
export function useAcceptChallenge(onDone?: () => void) {
  const trpc = useTRPC();
  const openSession = useOpenSession();
  return useMutation(
    trpc.lobby.accept.mutationOptions({
      onSuccess: ({ sessionId }) => {
        onDone?.();
        track('challenge', { action: 'accepted' });
        openSession(sessionId);
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
}

export function useDeclineChallenge(onDone?: () => void) {
  const trpc = useTRPC();
  return useMutation(
    trpc.lobby.decline.mutationOptions({
      onSuccess: () => {
        track('challenge', { action: 'declined' });
        onDone?.();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
}

/** One challenge: who, which mode and settings, and the buttons that fit `direction`. */
export function ChallengeCard({ challenge, direction }: { challenge: ChallengeView; direction: 'incoming' | 'outgoing' }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const ui = modeInfo(challenge.setup.mode);
  const accept = useAcceptChallenge();
  const decline = useDeclineChallenge();
  const cancel = useMutation(trpc.lobby.cancel.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const person = direction === 'incoming' ? challenge.from : challenge.to;

  return (
    <motion.div
      layout
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      style={tintStyle(ui.tint)}
      className={cn(
        'relative flex min-w-0 flex-wrap items-center gap-3',
        // Incoming challenges stand out on their own; your own ones are rows inside the "Your challenges" panel.
        direction === 'incoming' &&
          'arcade-panel bg-[color-mix(in_oklab,var(--tint)_14%,var(--card))] p-3 shadow-[0_6px_0_var(--ink),0_0_0_3px_var(--tint)]',
      )}
    >
      {person ? (
        <UserAvatar user={person} size={direction === 'incoming' ? 'lg' : 'md'} connection="online" />
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-[12px] border-3 border-ink bg-surface-2 text-muted-foreground">
          <UsersIcon className="size-5" />
        </span>
      )}
      <div className="flex min-w-32 flex-1 flex-col">
        {/* Long names wrap to a second line rather than losing most of the name to an ellipsis. */}
        <span className="arcade-label line-clamp-2 text-base leading-tight wrap-break-word">
          {direction === 'incoming' ? challenge.from.name : (challenge.to?.name ?? t`Anyone`)}
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 text-sm font-semibold text-muted-foreground">
          <Illustration name={ui.illustration} className="size-5 drop-shadow-none" />
          {t(ui.label)} · <span className="text-(--tint)">{t(describeSetup(challenge.setup))}</span>
        </span>
      </div>
      {/* On narrow screens the timer and buttons move under the name together instead of squeezing it. */}
      <div className="ml-auto flex items-center gap-2">
        <ExpiryRing challenge={challenge} />
        {direction === 'incoming' ? (
          <>
            {challenge.to && (
              <Button
                size="icon-sm"
                variant="secondary"
                aria-label={t`Decline`}
                disabled={decline.isPending}
                onClick={() => decline.mutate({ id: challenge.id })}
              >
                <XIcon />
              </Button>
            )}
            <Button size="sm" disabled={accept.isPending} onClick={() => accept.mutate({ id: challenge.id })}>
              {challenge.to ? <CheckIcon /> : <SwordsIcon />} <Trans>Play</Trans>
            </Button>
          </>
        ) : (
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label={t`Cancel challenge`}
            disabled={cancel.isPending}
            onClick={() => cancel.mutate({ id: challenge.id })}
          >
            <XIcon />
          </Button>
        )}
      </div>
    </motion.div>
  );
}
/** Challenges sent to you: up to 3 big cards, the rest behind "Show more". */
export function ChallengesToMe({ challenges }: { challenges: ChallengeView[] }) {
  const { limit, more } = useShown(3);
  const shown = challenges.slice(0, limit);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {shown.map((c) => (
          <ChallengeCard key={c.id} challenge={c} direction="incoming" />
        ))}
      </div>
      <ShowMore shown={shown.length} listed={challenges.length} total={challenges.length} onMore={more} />
    </>
  );
}
