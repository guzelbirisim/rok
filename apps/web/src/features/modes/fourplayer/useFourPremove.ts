import { fourPlayer } from '@rok/rules';
import type { FourPlayerView } from '@rok/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FourPremove, FourPremoveControl } from '@/boards/FourPlayerBoard';
import { useSettings } from '@/stores/settings';

const DROP_FLASH_MS = 450;
const NONE: readonly FourPremove[] = [];

/** The viewer's live pieces as a rules board, for premove targets. */
function boardOf(game: FourPlayerView): fourPlayer.Board {
  const board: fourPlayer.Board = Array.from({ length: fourPlayer.SIZE * fourPlayer.SIZE }, () => null);
  for (const piece of game.pieces) {
    const square = fourPlayer.parseSquare(piece.square);
    if (square !== null && piece.army === game.you && piece.live) board[square] = { army: piece.army, type: piece.type };
  }
  return board;
}

/**
 * One premove for 4 Player Chess, like Classic's: while the other armies are on turn the player queues a move;
 * it's played the moment their turn comes if it's still legal, otherwise dropped with a short red flash.
 * Off when the Premoves setting is off, for spectators and once the player is out.
 */
export function useFourPremove(game: FourPlayerView, onMove: (uci: string) => void, enabled: boolean): FourPremoveControl {
  const premovesOn = useSettings((s) => s.premoves);
  const you = game.you;
  const on = premovesOn && enabled && you !== null && game.turn !== null && game.players[you].status === 'active';
  const waiting = on && game.turn !== you;
  const [current, setCurrent] = useState<FourPremove | null>(null);
  const [dropped, setDropped] = useState<FourPremove | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  // Turning premoves off, leaving the game or the game ending forgets anything queued.
  if (!on && current !== null) setCurrent(null);

  const targets = useMemo(() => (waiting && you ? fourPlayer.premoveTargets(boardOf(game), you) : NONE), [waiting, you, game]);

  // The turn came round: legal moves are in, so play the premove or drop it.
  useEffect(() => {
    if (!current || !on || game.turn !== game.you || game.legalMoves.length === 0) return;
    setCurrent(null);
    const uci = fourPlayer.premoveToPlay(game.legalMoves, current.from, current.to);
    if (uci) onMoveRef.current(uci);
    else setDropped(current);
  }, [current, on, game.turn, game.you, game.legalMoves]);

  useEffect(() => {
    if (!dropped) return;
    const timer = window.setTimeout(() => setDropped(null), DROP_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [dropped]);

  return useMemo(() => ({ targets, current, dropped, set: setCurrent }), [targets, current, dropped]);
}
