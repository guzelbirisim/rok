import type { MoveInput, Side } from '@rok/rules';
import { type PremoveDecision, type PremoveQueueControl, usePremoveQueue } from '@/stores/premoves';
import { useSettings } from '@/stores/settings';
import { decidePremove, type Premove, plyOf } from './premove';

export type { Premove } from './premove';

/** Everything Board8 needs to queue, show and cancel premoves. Pass it as `<Board8 premove={...} />`. */
export interface PremoveControl extends PremoveQueueControl<Premove> {
  /** The side premoves are made for; null when they're off (spectating, game over, setting off). */
  color: Side | null;
}

interface BoardPremoveOptions {
  /** Which game (and board) the premoves are for. Every view of that game passes the same id, so they outlive PiP. */
  id: string;
  /** The position on the board (what the player sees). */
  fen: string;
  /** The player's side; null for spectators. */
  myColor: Side | null;
  /** False when the game is over or the player can't move at all. Default true. */
  enabled?: boolean;
}

/** Premoves on an 8x8 board with a mode's own rule for when one plays (`decide`) and how (`play`). */
export function useBoardPremoves<M>({
  id,
  fen,
  myColor,
  enabled = true,
  decide,
  play,
}: BoardPremoveOptions & {
  decide: (premove: Premove) => PremoveDecision<M>;
  play: (move: M) => boolean | undefined;
}): PremoveControl {
  const premovesOn = useSettings((s) => s.premoves);
  const color = premovesOn && enabled ? myColor : null;
  return { color, ...usePremoveQueue<Premove, M>(id, { on: color !== null, ply: plyOf(fen), decide, play }) };
}

export interface UsePremoveOptions extends BoardPremoveOptions {
  /** Plays a premove when its turn comes, exactly like a normal move (return false to reject it). */
  onMove: (move: MoveInput) => boolean | undefined;
}

/**
 * chess.com-style premoves: up to five queued while it's the opponent's turn, one played the moment each turn
 * comes back. When one is no longer legal it goes with a short flash, and the ones behind it go too.
 */
export function usePremove({ onMove, ...board }: UsePremoveOptions): PremoveControl {
  return useBoardPremoves({
    ...board,
    decide: (premove) => (board.myColor ? decidePremove(board.fen, board.myColor, premove) : { kind: 'wait' }),
    play: onMove,
  });
}
