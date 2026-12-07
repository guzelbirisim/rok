import type { MoveInput, Side } from '@rok/rules';
import { useEffect, useRef, useState } from 'react';
import { useQueuedPremove } from '@/stores/premoves';
import { useSettings } from '@/stores/settings';
import { decidePremove, type Premove } from './premove';

export type { Premove } from './premove';

/** Everything Board8 needs to queue, show and cancel one premove. Pass it as `<Board8 premove={...} />`. */
export interface PremoveControl {
  /** The side premoves are made for; null when they're off (spectating, game over, setting off). */
  color: Side | null;
  /** The queued premove, if any. */
  current: Premove | null;
  /** A premove that was just dropped because it became illegal; shown as a short red flash. */
  dropped: Premove | null;
  set(premove: Premove | null): void;
}

export interface UsePremoveOptions {
  /** Which game (and board) the premove is for. Every view of that game passes the same id, so a premove outlives PiP. */
  id: string;
  /** The position on the board (what the player sees). */
  fen: string;
  /** The player's side; null for spectators. */
  myColor: Side | null;
  /** Plays the premove when its turn comes, exactly like a normal move (return false to reject it). */
  onMove: (move: MoveInput) => boolean | undefined;
  /** False when the game is over or the player can't move at all. Default true. */
  enabled?: boolean;
}

const DROP_FLASH_MS = 450;

/**
 * One lichess-style premove: queued while it's the opponent's turn, played the moment the turn
 * comes back if it's still legal, otherwise dropped with a short flash.
 */
export function usePremove({ id, fen, myColor, onMove, enabled = true }: UsePremoveOptions): PremoveControl {
  const premovesOn = useSettings((s) => s.premoves);
  const color = premovesOn && enabled ? myColor : null;
  const [current, setCurrent] = useQueuedPremove<Premove>(id, color !== null);
  const [dropped, setDropped] = useState<Premove | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  useEffect(() => {
    if (!current || !color) return;
    const decision = decidePremove(fen, color, current);
    if (decision.kind === 'wait') return;
    setCurrent(null);
    const played = decision.kind === 'play' && onMoveRef.current(decision.move) !== false;
    if (!played) setDropped(current);
  }, [fen, color, current, setCurrent]);

  useEffect(() => {
    if (!dropped) return;
    const timer = window.setTimeout(() => setDropped(null), DROP_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [dropped]);

  return { color, current, dropped, set: setCurrent };
}
