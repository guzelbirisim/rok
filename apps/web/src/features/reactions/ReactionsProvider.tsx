import {
  freshReactionBudget,
  type ReactionBudget,
  type ReactionEmote,
  type ReactionView,
  reactionWaitMs,
  type SessionView,
  spendReaction,
} from '@rok/shared';
import { skipToken, useMutation } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useSettings } from '@/stores/settings';
import { isThrow, pickSpot, type Spot } from './placement';

/** A reaction on screen right now, with the spot this screen picked for it. */
export interface ShownReaction extends ReactionView {
  spot: Spot;
  /** The game it was sent in: a rematch opens on the same screen while the last ones fade. */
  sessionId: string;
}

interface ReactionsValue {
  /** The Reactions setting. */
  on: boolean;
  shown: ShownReaction[];
  send(emote: ReactionEmote): void;
  /** True while this player has to wait before the next reaction (the server's limit, mirrored). */
  cooling: boolean;
}

const ReactionsContext = createContext<ReactionsValue | null>(null);

/** Null outside a game screen. */
export const useReactions = () => useContext(ReactionsContext);

/** Most reactions on screen at once; a newer one pushes out the oldest. */
const MAX_SHOWN = 6;
/** How long each kind stays, matching its animation. */
export const THROW_MS = 2200;
export const FLOAT_MS = 1900;

// One budget per player, like the server's (it counts across games).
let budget: ReactionBudget | null = null;

/**
 * Follows one game's reactions while the setting is on and the game has started, and sends them.
 * Wrap the whole game screen; the board overlay, the button and the picture-in-picture corner read it.
 */
export function ReactionsProvider({ session, children }: { session: Pick<SessionView, 'id' | 'status'>; children: ReactNode }) {
  const trpc = useTRPC();
  const on = useSettings((s) => s.reactions);
  const live = session.status !== 'waiting';
  const sessionId = session.id;
  const [shown, setShown] = useState<ShownReaction[]>([]);
  const [coolUntil, setCoolUntil] = useState(0);
  const timers = useRef(new Set<number>());

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) window.clearTimeout(timer);
      pending.clear();
    };
  }, []);

  useEffect(() => {
    if (coolUntil === 0) return;
    const timer = window.setTimeout(() => setCoolUntil(0), Math.max(0, coolUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [coolUntil]);

  const onData = useCallback(
    (reaction: ReactionView) => {
      setShown((list) =>
        [
          ...list,
          {
            ...reaction,
            sessionId,
            spot: pickSpot(
              reaction.emote,
              list.map((r) => r.spot),
            ),
          },
        ].slice(-MAX_SHOWN),
      );
      const timer = window.setTimeout(
        () => {
          timers.current.delete(timer);
          setShown((list) => list.filter((r) => r.id !== reaction.id));
        },
        isThrow(reaction.emote) ? THROW_MS : FLOAT_MS,
      );
      timers.current.add(timer);
    },
    [sessionId],
  );

  useSubscription(trpc.reactions.watch.subscriptionOptions(on && live ? { sessionId } : skipToken, { onData }));

  const { mutate } = useMutation(trpc.reactions.send.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const send = useCallback(
    (emote: ReactionEmote) => {
      const now = Date.now();
      const next = spendReaction(budget ?? freshReactionBudget(now), now);
      if (!next) return;
      budget = next;
      const wait = reactionWaitMs(next, now);
      if (wait > 0) setCoolUntil(now + wait);
      mutate({ sessionId, emote }, { onSuccess: () => track('reaction', { emote }) });
    },
    [mutate, sessionId],
  );

  const value = useMemo(
    () => ({ on, shown: shown.filter((r) => r.sessionId === sessionId), send, cooling: coolUntil > 0 }),
    [on, shown, sessionId, send, coolUntil],
  );
  return <ReactionsContext value={value}>{children}</ReactionsContext>;
}
