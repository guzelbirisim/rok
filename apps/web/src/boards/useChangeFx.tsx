import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { playSound } from '@/lib/sound';
import { type BoardChange, biggerTier, type Promotion } from './boardFx';
import { ARRIVAL_MS, useArrivals, usePieceMotion } from './pieceFlight';
import { useBoardFx } from './useBoardFx';

/**
 * Sound and effects for boards that draw their own pieces (4 Player, Chaos): a capture plays the capture sound
 * (with an owned effects pack, each capture goes off on its square with the biggest tier's sound), and a promoted
 * piece arcs in from beside the board. `nonce` changes with every new position and `change` is what the move into
 * it did (null when it wasn't one move). Hide the piece on every square in `arriving` and render `layer` anywhere.
 */
export function useChangeFx<S extends string | number, P>(
  nonce: number,
  change: BoardChange<S, P> | null,
  {
    squareEl,
    board,
    art,
  }: {
    squareEl: (square: S) => Element | null;
    /** The board's outer element: shaken by heavy hits, and the side a promoted piece arrives from. */
    board: () => Element | null;
    /** The promoted piece and the pawn it replaces, drawn at the square's size. */
    art: (promotion: Promotion<S, P>) => { piece: ReactNode; pawn: ReactNode };
  },
): { arriving: ReadonlySet<string>; layer: ReactNode } {
  const fx = useBoardFx();
  const motion = usePieceMotion();
  const arrivals = useArrivals((square) => fx.promoted(square, true));
  const handled = useRef(nonce);

  // Runs after every render but acts once per position, before it paints, so effects measure the squares as drawn.
  useLayoutEffect(() => {
    if (handled.current === nonce) return;
    handled.current = nonce;
    if (!change) return;
    const frame = board();
    const [first, ...rest] = change.blasts;
    if (first && !change.quiet) playSound(fx.captureSound(rest.reduce((t, b) => biggerTier(t, b.tier), first.tier)));
    for (const blast of change.blasts) fx.blast(squareEl(blast.square), blast.tier, { atomic: change.atomic, shake: frame });
    const promotion = change.promotion;
    if (!promotion) return;
    const square = squareEl(promotion.square);
    if (motion && square && frame) {
      arrivals.start({
        id: `promotion-${nonce}`,
        key: String(promotion.square),
        square,
        board: frame,
        ...art(promotion),
        ms: ARRIVAL_MS,
      });
    } else fx.promoted(square, true);
  });

  return { arriving: arrivals.arriving, layer: arrivals.layer };
}
