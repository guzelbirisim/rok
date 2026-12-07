import type { MoveInput, Side } from '@rok/rules';
import { moveToUci } from '@rok/rules';
import type { BughouseBoardView, BughouseLegal, DropRole } from '@rok/shared';
import { Chess } from 'chess.js';
import { useEffect, useState } from 'react';
import { type DropControl, useDropControl } from '@/boards/Pocket';
import { fenAfterDrop } from '@/boards/pocketFen';
import { type PremoveControl, usePremove } from '@/boards/usePremove';
import { useQueuedPremove } from '@/stores/premoves';
import type { GameViewProps } from '../types';
import { type DropPremove, decideDropPremove, dropPremoveSquares } from './dropPremove';

type Send = GameViewProps<'bughouse'>['send'];

/** A move or drop shown before the server confirms it. */
interface Pending {
  ply: number;
  fen: string;
  lastMove: { from: string; to: string };
  drop: DropRole | null;
}

const NO_DROPS: Record<DropRole, string[]> = { p: [], n: [], b: [], r: [], q: [] };

const DROP_FLASH_MS = 450;

export interface BoardPlay {
  /** The viewer's color on this board, or null when they don't play it. */
  color: Side | null;
  /** It's the viewer's turn here and nothing is on its way to the server. */
  myTurn: boolean;
  /** The viewer's own move or drop, shown until the server confirms it. */
  shown: Pending | null;
  onMove: (move: MoveInput) => boolean;
  premove: PremoveControl;
  /** Pocket picking: real drops on the viewer's turn, queued drops (premoves) during the opponent's. */
  control: DropControl;
  /** Squares each pocket piece can go to now (or be queued for). */
  dropSquares: Record<DropRole, string[]>;
  queuedDrop: DropPremove | null;
  /** A queued drop that became illegal, for a short red flash. */
  droppedDrop: DropPremove | null;
  cancelDrop: () => void;
}

/**
 * Everything the viewer does on one Bughouse board: moves and drops shown at once, one premove at a
 * time (a move through Board8, or a drop queued from the pocket), played the moment the turn comes if
 * still legal. A player on both boards (2v1) has one of these per board. Both views run it (`useBoardPlays`),
 * so a premove queued in the full view stays through PiP and still plays there.
 */
export function useBoardPlay(
  sessionId: string,
  board: BughouseBoardView,
  color: Side | null,
  legal: BughouseLegal,
  playing: boolean,
  send: Send,
): BoardPlay {
  const [pending, setPending] = useState<Pending | null>(null);
  const shown = pending?.ply === board.moves.length ? pending : null;
  const mine = playing && color !== null;
  const myTurn = mine && board.turn === color && !shown;

  function submit(move: string, next: Omit<Pending, 'ply'> | null) {
    const ply = board.moves.length;
    if (next) setPending({ ply, ...next });
    void send({ type: 'move', board: board.id, move, ply }).then((ok) => {
      if (!ok) setPending((p) => (p?.ply === ply ? null : p));
    });
  }

  function onMove(move: MoveInput): boolean {
    const uci = moveToUci(move);
    if (!legal.moves.includes(uci)) return false;
    let fen: string | null = null;
    try {
      const chess = new Chess(board.fen);
      chess.move(move);
      fen = chess.fen();
    } catch {
      // chess.js can't follow every bughouse position; the server's answer will show it.
    }
    submit(uci, fen ? { fen, lastMove: { from: move.from, to: move.to }, drop: null } : null);
    return true;
  }

  function onDrop(role: DropRole, square: string) {
    const letter = board.turn === 'white' ? role.toUpperCase() : role;
    submit(`${role.toUpperCase()}@${square}`, {
      fen: fenAfterDrop(board.fen, letter, square),
      lastMove: { from: square, to: square },
      drop: role,
    });
  }

  const premove = usePremove({ id: `${sessionId}:${board.id}`, fen: shown?.fen ?? board.fen, myColor: color, onMove, enabled: mine });
  // Premoves off (setting, game over): a queued drop goes too.
  const [queuedDrop, setQueuedDrop] = useQueuedPremove<DropPremove>(`${sessionId}:${board.id}:drop`, premove.color !== null);
  const [droppedDrop, setDroppedDrop] = useState<DropPremove | null>(null);
  const queueing = premove.color !== null && !myTurn && board.turn !== color && !shown;

  const dropSquares = myTurn ? legal.drops : queueing && color ? dropPremoveSquares(board.fen, board.pockets[color]) : NO_DROPS;
  const control = useDropControl(dropSquares, myTurn || queueing, (role, square) => {
    if (myTurn) return onDrop(role, square);
    // One premove at a time: a queued drop replaces a queued move.
    premove.set(null);
    setQueuedDrop({ role, square });
  });

  // A queued move replaces a queued drop.
  const queuedMove = premove.current;
  useEffect(() => {
    if (queuedMove) setQueuedDrop(null);
  }, [queuedMove, setQueuedDrop]);

  // Play the queued drop when the turn comes, or drop it if it isn't legal then. It reads this
  // render's position and legal drops, so it runs after every render.
  useEffect(() => {
    if (!queuedDrop || !color || shown) return;
    const decision = decideDropPremove(board.turn, color, legal, queuedDrop);
    if (decision === 'wait') return;
    setQueuedDrop(null);
    if (decision === 'play') onDrop(queuedDrop.role, queuedDrop.square);
    else setDroppedDrop(queuedDrop);
  });

  useEffect(() => {
    if (!droppedDrop) return;
    const timer = window.setTimeout(() => setDroppedDrop(null), DROP_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [droppedDrop]);

  useEffect(() => {
    if (!queuedDrop) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQueuedDrop(null);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [queuedDrop, setQueuedDrop]);

  return {
    color: mine ? color : null,
    myTurn,
    shown,
    onMove,
    premove,
    control,
    dropSquares,
    queuedDrop,
    droppedDrop,
    cancelDrop: () => setQueuedDrop(null),
  };
}
