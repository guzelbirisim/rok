import type { MoveInput, Side } from '@rok/rules';
import { moveToUci } from '@rok/rules';
import type { BughouseBoardView, BughouseLegal, DropRole } from '@rok/shared';
import { Chess } from 'chess.js';
import { useState } from 'react';
import { type DropControl, useDropControl } from '@/boards/Pocket';
import { fenAfterDrop } from '@/boards/pocketFen';
import { type Premove, premovedFen } from '@/boards/premove';
import { type PremoveControl, useBoardPremoves } from '@/boards/usePremove';
import { playSound } from '@/lib/sound';
import type { GameViewProps } from '../types';
import { decideBughousePremove, dropPremoveSquares } from './dropPremove';

type Send = GameViewProps<'bughouse'>['send'];

/** A move or drop shown before the server confirms it. */
interface Pending {
  ply: number;
  fen: string;
  lastMove: { from: string; to: string };
  drop: DropRole | null;
}

const NO_DROPS: Record<DropRole, string[]> = { p: [], n: [], b: [], r: [], q: [] };

export interface BoardPlay {
  /** The viewer's color on this board, or null when they don't play it. */
  color: Side | null;
  /** It's the viewer's turn here and nothing is on its way to the server. */
  myTurn: boolean;
  /** The viewer's own move or drop, shown until the server confirms it. */
  shown: Pending | null;
  onMove: (move: MoveInput) => boolean;
  /** Queued moves and drops, in the order they were made. */
  premove: PremoveControl;
  /** Pocket picking: real drops on the viewer's turn, queued drops (premoves) during the opponent's. */
  control: DropControl;
  /** Squares each pocket piece can go to now (or be queued for). */
  dropSquares: Record<DropRole, string[]>;
}

/**
 * Everything the viewer does on one Bughouse board: moves and drops shown at once, and premoves (moves through
 * Board8, drops from the pocket), one played each time the turn comes if still legal. A player on both boards
 * (2v1) has one of these per board. Both views run it (`useBoardPlays`), so premoves queued in the full view
 * stay through PiP and still play there.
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

  const fen = shown?.fen ?? board.fen;
  const premove = useBoardPremoves<Premove>({
    id: `${sessionId}:${board.id}`,
    fen,
    myColor: color,
    enabled: mine,
    decide: (next) => (shown || !color ? { kind: 'wait' } : decideBughousePremove(board.turn, color, legal, next)),
    play: (next) => {
      if (!next.drop) return onMove(next);
      onDrop(next.drop, next.to);
      return true;
    },
  });
  const queueing = premove.color !== null && !myTurn;

  /** Where pocket pieces can be queued to, on the board and with the pocket as the premoves so far leave them. */
  function queuedDropSquares(side: Side) {
    const pocket = { ...board.pockets[side] };
    for (const role of [shown?.drop, ...premove.queue.map((m) => m.drop)]) if (role) pocket[role] = Math.max(0, pocket[role] - 1);
    return dropPremoveSquares(premovedFen(fen, side, premove.queue), pocket);
  }
  const dropSquares = myTurn ? legal.drops : queueing && color ? queuedDropSquares(color) : NO_DROPS;
  const control = useDropControl(dropSquares, myTurn || queueing, (role, square) => {
    if (myTurn) onDrop(role, square);
    else if (premove.add({ from: square, to: square, drop: role })) playSound('clack');
  });

  return {
    color: mine ? color : null,
    myTurn,
    shown,
    onMove,
    premove,
    control,
    dropSquares,
  };
}
