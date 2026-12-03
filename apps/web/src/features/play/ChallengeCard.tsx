import type { ChallengeView } from '@chessdc/shared';
import { useMutation } from '@tanstack/react-query';
import { CheckIcon, SwordsIcon, UsersIcon, XIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';
import { useOpenSession } from '../session/openSession';

/** Accept a challenge and jump into the game. Shared by the lobby and the global toasts. */
export function useAcceptChallenge(onDone?: () => void) {
  const trpc = useTRPC();
  const openSession = useOpenSession();
  return useMutation(
    trpc.lobby.accept.mutationOptions({
      onSuccess: ({ sessionId }) => {
        onDone?.();
        openSession(sessionId);
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
}

export function useDeclineChallenge(onDone?: () => void) {
  const trpc = useTRPC();
  return useMutation(trpc.lobby.decline.mutationOptions({ onSuccess: () => onDone?.(), onError: (err) => toast.error(errorMessage(err)) }));
}

/** One challenge: who, which mode and settings, and the buttons that fit `direction`. */
export function ChallengeCard({ challenge, direction }: { challenge: ChallengeView; direction: 'incoming' | 'outgoing' }) {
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
      className="relative flex items-center gap-3 overflow-hidden rounded-3xl bg-[linear-gradient(120deg,color-mix(in_oklab,var(--tint)_32%,var(--card))_0%,var(--card)_70%)] p-3 shadow-soft"
    >
      {person ? (
        <UserAvatar user={person} size="lg" connection="online" />
      ) : (
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-surface-2 text-muted-foreground">
          <UsersIcon className="size-7" />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-display text-lg leading-tight font-semibold">
          {direction === 'incoming' ? challenge.from.name : (challenge.to?.name ?? 'Anyone')}
        </span>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
          <Illustration name={ui.illustration} className="size-5 drop-shadow-none" />
          {ui.label} · <span className="text-(--tint)">{describeSetup(challenge.setup)}</span>
        </span>
      </div>
      {direction === 'incoming' ? (
        <div className="flex gap-2">
          {challenge.to && (
            <Button
              size="icon-sm"
              variant="secondary"
              aria-label="Decline"
              disabled={decline.isPending}
              onClick={() => decline.mutate({ id: challenge.id })}
            >
              <XIcon />
            </Button>
          )}
          <Button size="sm" disabled={accept.isPending} onClick={() => accept.mutate({ id: challenge.id })}>
            {challenge.to ? <CheckIcon /> : <SwordsIcon />} Play
          </Button>
        </div>
      ) : (
        <Button
          size="icon-sm"
          variant="secondary"
          aria-label="Cancel challenge"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate({ id: challenge.id })}
        >
          <XIcon />
        </Button>
      )}
    </motion.div>
  );
}
