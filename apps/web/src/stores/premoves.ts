import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';

/** How many premoves can wait at once, as on chess.com. */
export const MAX_PREMOVES = 5;

/** The premoves waiting in one game (or on one board of it), next one first. */
export interface PremoveQueue<T> {
  moves: readonly T[];
  /** The next premove waits until the board has more plies than this: a move just sent can still be on its way. */
  after: number;
  /** The most plies the board had while these waited. Fewer means a move was refused or taken back. */
  seen: number;
}

export type PremoveDecision<M> = { kind: 'wait' } | { kind: 'play'; move: M } | { kind: 'drop' };

/**
 * Kept outside the views: Discord switching between PiP and the full view swaps a mode's CompactView for its
 * GameView, and premoves held in either one's own state were lost with it. Every view of a game uses the same id.
 */
const usePremoveStore = create<{ queues: Readonly<Record<string, PremoveQueue<unknown>>> }>()(() => ({ queues: {} }));

const queueOf = <T>(id: string) => usePremoveStore.getState().queues[id] as PremoveQueue<T> | undefined;

function setQueue<T>(id: string, queue: PremoveQueue<T>): void {
  usePremoveStore.setState(({ queues }) => ({ queues: { ...queues, [id]: queue } }));
}

const NONE: readonly never[] = [];

/** Puts a premove behind the ones already waiting; false when the queue is full. `after`: see `PremoveQueue`. */
export function addPremove<T>(id: string, premove: T, ply: number, after = -1): boolean {
  const queue = queueOf<T>(id);
  if (queue && queue.moves.length >= MAX_PREMOVES) return false;
  setQueue<T>(id, {
    moves: [...(queue?.moves ?? NONE), premove],
    after: Math.max(after, queue?.after ?? -1),
    seen: Math.max(ply, queue?.seen ?? 0),
  });
  return true;
}

export function clearPremoves(id: string): void {
  if (!queueOf(id)) return;
  usePremoveStore.setState(({ queues }) => {
    const { [id]: _, ...rest } = queues;
    return { queues: rest };
  });
}

/**
 * Looks at the next premove of `id` now that the board has `ply` plies: keeps waiting, or takes it off the queue and
 * plays it. One that can't be played takes the rest with it, since they were planned on top of it; it's returned so
 * the board can flash it. So does a board that went back (a refused move, a takeback), quietly.
 */
export function stepPremoves<T, M>(
  id: string,
  ply: number,
  decide: (premove: T) => PremoveDecision<M>,
  play: (move: M) => boolean | undefined,
): T | null {
  const queue = queueOf<T>(id);
  const next = queue?.moves[0];
  if (!queue || next === undefined) return null;
  if (ply < queue.seen) {
    clearPremoves(id);
    return null;
  }
  const decision = ply > queue.after ? decide(next) : ({ kind: 'wait' } as const);
  if (decision.kind === 'wait') {
    if (ply > queue.seen) setQueue(id, { ...queue, seen: ply });
    return null;
  }
  const rest = queue.moves.slice(1);
  if (rest.length > 0) setQueue(id, { moves: rest, after: ply + 1, seen: ply });
  else clearPremoves(id);
  if (decision.kind === 'play' && play(decision.move) !== false) return null;
  clearPremoves(id);
  return next;
}

/** Every waiting queue by id, for a screen that watches several boards. */
export const usePremoveQueues = () => usePremoveStore((s) => s.queues);

const DROP_FLASH_MS = 450;

/** Something shown for a moment: a premove that couldn't be played flashes red, then it's gone. */
export function useDroppedFlash<T>(): [T | null, (dropped: T) => void] {
  const [dropped, setDropped] = useState<T | null>(null);
  useEffect(() => {
    if (!dropped) return;
    const timer = window.setTimeout(() => setDropped(null), DROP_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [dropped]);
  return [dropped, setDropped];
}

export interface PremoveQueueOptions<T, M> {
  /** False forgets everything queued: premoves turned off, the player out, the game over. */
  on: boolean;
  /** Plies on the board as the player sees it, a move still on its way included. */
  ply: number;
  decide: (premove: T) => PremoveDecision<M>;
  /** Plays a premove like a normal move; false when it was rejected. */
  play: (move: M) => boolean | undefined;
}

export interface PremoveQueueControl<T> {
  queue: readonly T[];
  /** A premove that couldn't be played, for a short red flash. */
  dropped: T | null;
  /** False when the queue is full. */
  add: (premove: T) => boolean;
  clear: () => void;
}

/** The premoves queued for `id`: shown, added to and played one per turn, each the moment the turn comes. */
export function usePremoveQueue<T, M>(id: string, options: PremoveQueueOptions<T, M>): PremoveQueueControl<T> {
  const { on, ply } = options;
  const queue = usePremoveStore((s) => s.queues[id]?.moves ?? NONE) as readonly T[];
  const [dropped, setDropped] = useDroppedFlash<T>();
  const latest = useRef(options);
  latest.current = options;

  // After every render: what decides (the legal moves, a brain's call) can change without the position changing.
  // It reads the queue from the store, so running twice never plays a premove twice.
  useEffect(() => {
    if (!on) {
      clearPremoves(id);
      return;
    }
    const failed = stepPremoves<T, M>(id, ply, latest.current.decide, latest.current.play);
    if (failed) setDropped(failed);
  });

  return {
    queue: on ? queue : NONE,
    dropped,
    add: (premove) => addPremove(id, premove, ply),
    clear: () => clearPremoves(id),
  };
}

/**
 * True when `move` (`from-to`) was the next premove on the board before it was played: its piece already stands there,
 * so sliding it in again would look like a second move.
 */
export function useShownAhead(move: string | null, queue: readonly string[]): boolean {
  const next = useRef<string | undefined>(undefined);
  const [state, setState] = useState({ move, ahead: false });
  const ahead = state.move === move ? state.ahead : move !== null && next.current === move;
  if (state.move !== move) setState({ move, ahead });
  useEffect(() => {
    next.current = queue[0];
  });
  return ahead;
}
