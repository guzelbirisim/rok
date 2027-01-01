import { fourPlayer } from '@rok/rules';
import type { FourPiece, FourPlayerView } from '@rok/shared';
import { useMemo } from 'react';
import type { FourPremove, FourPremoveControl } from '@/boards/FourPlayerBoard';
import { usePremoveQueue } from '@/stores/premoves';
import { useSettings } from '@/stores/settings';

const NONE: readonly FourPremove[] = [];

/**
 * Premoves for 4 Player Chess, like Classic's: while the other armies are on turn the player queues moves, and each
 * turn plays the next one the moment it comes; one that isn't legal any more flashes red and takes the rest with it.
 * Off when the Premoves setting is off, for spectators and once the player is out. `id` is the session's, `pieces`
 * the board as shown, and `pending` true while the player's own move is on its way.
 */
export function useFourPremove(
  id: string,
  game: FourPlayerView,
  { pieces, pending, enabled, onMove }: { pieces: readonly FourPiece[]; pending: boolean; enabled: boolean; onMove: (uci: string) => void },
): FourPremoveControl {
  const premovesOn = useSettings((s) => s.premoves);
  const you = game.you;
  const on = premovesOn && enabled && you !== null && game.turn !== null && game.players[you].status === 'active';
  const waiting = on && (pending || game.turn !== you);

  const { queue, ...control } = usePremoveQueue<FourPremove, string>(id, {
    on,
    ply: game.ply + (pending ? 1 : 0),
    decide: ({ from, to }) => {
      // The turn can come before the legal moves do.
      if (pending || game.turn !== you || game.legalMoves.length === 0) return { kind: 'wait' };
      const uci = fourPlayer.premoveToPlay(game.legalMoves, from, to);
      return uci ? { kind: 'play', move: uci } : { kind: 'drop' };
    },
    play: (uci) => {
      onMove(uci);
      return true;
    },
  });

  const board = useMemo(() => {
    if (!on || !you) return null;
    const cells: (FourPiece | null)[] = Array.from({ length: fourPlayer.SIZE * fourPlayer.SIZE }, () => null);
    for (const piece of pieces) {
      const square = fourPlayer.parseSquare(piece.square);
      if (square !== null) cells[square] = piece;
    }
    return fourPlayer.premovedBoard(cells, you, queue, game.variant);
  }, [on, you, pieces, queue, game.variant]);
  const shown = useMemo(
    () => (board && queue.length > 0 ? board.flatMap((p, i) => (p ? [{ ...p, square: fourPlayer.squareName(i) }] : [])) : pieces),
    [board, queue, pieces],
  );
  const targets = useMemo(() => (waiting && you && board ? fourPlayer.premoveTargets(board, you) : NONE), [waiting, you, board]);

  return { ...control, queue, targets, pieces: shown };
}
