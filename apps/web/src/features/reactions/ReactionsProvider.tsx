import {
  freshReactionBudget,
  type ReactionArt,
  type ReactionBudget,
  type ReactionPlace,
  type ReactionView,
  reactionWaitMs,
  type SessionView,
  spendReaction,
} from '@rok/shared';
import { skipToken, useMutation } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { localStore } from '@/lib/storage';
import { track } from '@/lib/telemetry';
import { noteCue } from '@/lib/telemetry/context';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useSettings } from '@/stores/settings';
import { squaresBox } from './boardBox';
import { type BoardTurns, motionOf, pickSpot, placeOf, type Spot } from './placement';
import { useRecentReactions } from './recent';

/** A reaction on screen right now, with the frame spot this screen picked for it in case it has no place. */
export type ShownReaction = ReactionView & {
  spot: Spot;
  /** The game it was sent in: a rematch opens on the same screen while the last ones fade. */
  sessionId: string;
};

/** The board reactions land on: its box on this screen and how it's turned (null: reactions stay on its frame). */
interface BoardSpot {
  el: HTMLElement | null;
  turns: BoardTurns | null;
}

interface ReactionsValue {
  /** The Reactions setting. */
  on: boolean;
  shown: ShownReaction[];
  /** Sends one; `place` drops it on a spot (left out: a quick throw onto the frame). */
  send(art: ReactionArt, place?: ReactionPlace): void;
  /** True while this player has to wait before the next reaction (the server's limit, mirrored). */
  cooling: boolean;
  /** The board can take a spot: one board with a known orientation. */
  canPlace: boolean;
  /** Called by the board overlay with its box and orientation. */
  setBoard(board: BoardSpot): void;
  /** Where a drop at this point of the screen lands, or undefined when this board can't take a spot. */
  placeAt(clientX: number, clientY: number): ReactionPlace | undefined;
  /** The picked reaction waiting for a tap on a spot (tap to place), or null. */
  aiming: ReactionArt | null;
  aim(art: ReactionArt | null): void;
  /** Picking a reaction asks for a spot first (else it's thrown at once); remembered on this device. */
  aimFirst: boolean;
  setAimFirst(on: boolean): void;
}

const ReactionsContext = createContext<ReactionsValue | null>(null);

/** Null outside a game screen. */
export const useReactions = () => useContext(ReactionsContext);

/** Most reactions on screen at once, and most stickers among them; a newer one pushes out the oldest. */
const MAX_SHOWN = 6;
const MAX_STICKERS = 3;
/** How long each kind stays, matching its animation. */
export const THROW_MS = 1900;
export const FLOAT_MS = 1900;
export const STICKER_MS = 2900;
export const SHOWN_MS = { throw: THROW_MS, float: FLOAT_MS, sticker: STICKER_MS } as const;

const AIM_KEY = 'chessdc.reactionAim';
/** Reactions landing closer together than this share one pop. */
const POP_GAP_MS = 300;

// One budget per player, like the server's (it counts across games).
let budget: ReactionBudget | null = null;

/** Adds `next`, keeping at most MAX_STICKERS stickers and MAX_SHOWN in all (the oldest go first). */
function withReaction(list: ShownReaction[], next: ShownReaction): ShownReaction[] {
  let kept = [...list, next];
  const stickers = kept.filter((r) => r.sticker);
  if (stickers.length > MAX_STICKERS) {
    const drop = new Set(stickers.slice(0, stickers.length - MAX_STICKERS));
    kept = kept.filter((r) => !drop.has(r));
  }
  return kept.slice(-MAX_SHOWN);
}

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
  const [aiming, aim] = useState<ReactionArt | null>(null);
  const [aimFirst, setAimFirstState] = useState(() => localStore.get(AIM_KEY) !== '0');
  const [canPlace, setCanPlace] = useState(false);
  const board = useRef<BoardSpot>({ el: null, turns: null });
  const timers = useRef(new Set<number>());
  const lastPop = useRef(0);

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
      const motion = motionOf(reaction);
      if (!reaction.mine) noteCue('reaction');
      // One pop per burst: a crowd of spectators shouldn't sound like popcorn.
      const now = Date.now();
      if (!reaction.mine && now - lastPop.current > POP_GAP_MS) {
        lastPop.current = now;
        playSound('reaction');
      }
      setShown((list) =>
        withReaction(list, {
          ...reaction,
          sessionId,
          spot: pickSpot(
            motion,
            list.map((r) => r.spot),
          ),
        }),
      );
      const timer = window.setTimeout(() => {
        timers.current.delete(timer);
        setShown((list) => list.filter((r) => r.id !== reaction.id));
      }, SHOWN_MS[motion]);
      timers.current.add(timer);
    },
    [sessionId],
  );

  useSubscription(trpc.reactions.watch.subscriptionOptions(on && live ? { sessionId } : skipToken, { onData }));

  const { mutate } = useMutation(trpc.reactions.send.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const send = useCallback(
    (art: ReactionArt, place?: ReactionPlace) => {
      const now = Date.now();
      const next = spendReaction(budget ?? freshReactionBudget(now), now);
      if (!next) return;
      budget = next;
      const wait = reactionWaitMs(next, now);
      if (wait > 0) setCoolUntil(now + wait);
      const what = art.sticker ? { sticker: art.sticker } : { emote: art.emote };
      mutate(
        { sessionId, place, ...what },
        {
          onSuccess: () => {
            useRecentReactions.getState().remember(art);
            track('reaction', { ...what, placed: place !== undefined });
          },
        },
      );
    },
    [mutate, sessionId],
  );

  const setBoard = useCallback((next: BoardSpot) => {
    board.current = next;
    setCanPlace(next.el !== null && next.turns !== null);
  }, []);

  const placeAt = useCallback((clientX: number, clientY: number) => {
    const { el, turns } = board.current;
    if (!el || turns === null) return undefined;
    const box = squaresBox(el);
    if (box.width === 0 || box.height === 0) return undefined;
    return placeOf([(clientX - box.left) / box.width, (clientY - box.top) / box.height], turns);
  }, []);

  const setAimFirst = useCallback((value: boolean) => {
    setAimFirstState(value);
    localStore.set(AIM_KEY, value ? '1' : '0');
  }, []);

  // Leaving the game, or reactions going off, drops a pick waiting for its spot.
  useEffect(() => {
    if (!on || !live || !canPlace) aim(null);
  }, [on, live, canPlace]);

  const value = useMemo<ReactionsValue>(
    () => ({
      on,
      shown: shown.filter((r) => r.sessionId === sessionId),
      send,
      cooling: coolUntil > 0,
      canPlace,
      setBoard,
      placeAt,
      aiming,
      aim,
      aimFirst,
      setAimFirst,
    }),
    [on, shown, sessionId, send, coolUntil, canPlace, setBoard, placeAt, aiming, aimFirst, setAimFirst],
  );
  return <ReactionsContext value={value}>{children}</ReactionsContext>;
}
