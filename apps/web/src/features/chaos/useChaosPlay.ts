import { type BoardCell, decodeBoard, type Geometry, geometryOf, type PieceKind, shapeOf, type ViewMove } from '@rok/rules/chaos';
import type { ChaosDuelView, ChaosFfaView } from '@rok/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { playSound } from '@/lib/sound';
import { usePendingWrite } from '../modes/shared/pendingWrite';
import { applyLocally } from './moveInput';

const NO_MOVES: readonly ViewMove[] = [];

/** What a Chaos game view needs to draw and play the board. */
export interface ChaosPlay {
  geometry: Geometry;
  /** The board shown now, with our unconfirmed move applied. */
  cells: readonly BoardCell[];
  /** Legal moves now; empty while our move is on its way. */
  moves: readonly ViewMove[];
  lastMove: { from: number | null; to: number | null } | null;
  checks: readonly number[];
  hill: readonly number[];
  onMove: (move: ViewMove) => void;
  /** Crazyhouse: squares each pocket kind can drop on now. */
  drops: ReadonlyMap<PieceKind, readonly number[]>;
  /** The pocket piece picked for a drop. */
  dropKind: PieceKind | null;
  setDropKind: (kind: PieceKind | null) => void;
  dropMove: (kind: PieceKind, square: number) => void;
}

type MoveCommand = { type: 'move'; id: string; ply: number };

const pieceCount = (cells: readonly BoardCell[]) => cells.reduce((n, cell) => (cell && cell !== 'fog' ? n + 1 : n), 0);

/**
 * The board as this viewer plays it: the engine view decoded, our move shown before the server
 * confirms it, sounds as the game moves on, and Crazyhouse drops picked from the pocket.
 */
export function useChaosPlay(game: ChaosDuelView | ChaosFfaView, send: (command: MoveCommand) => Promise<boolean>): ChaosPlay {
  const board = game.board;
  const geometry = geometryOf(shapeOf(game.config));
  const decoded = useMemo(() => (board ? decodeBoard(geometry, board.board) : []), [board, geometry]);
  const { pending, run } = usePendingWrite<ViewMove>(game.ply);
  const [dropKind, setDropKind] = useState<PieceKind | null>(null);

  const cells = useMemo(() => (pending && game.you ? applyLocally(decoded, pending, game.you) : decoded), [decoded, pending, game.you]);
  const moves = pending || !board ? NO_MOVES : board.moves;

  const drops = useMemo(() => {
    const map = new Map<PieceKind, number[]>();
    for (const move of moves) if (move.drop) map.set(move.drop, [...(map.get(move.drop) ?? []), move.to]);
    return map;
  }, [moves]);

  // Sounds for every move, ours included once the server confirms it.
  const previous = useRef({ ply: game.ply, count: pieceCount(decoded) });
  useEffect(() => {
    const before = previous.current;
    const count = pieceCount(decoded);
    previous.current = { ply: game.ply, count };
    if (game.ply <= before.ply || !board) return;
    playSound(board.checks.length > 0 ? 'check' : count < before.count ? 'capture' : 'move');
  }, [game.ply, decoded, board]);

  function onMove(move: ViewMove) {
    setDropKind(null);
    const ply = game.ply;
    run(move, () => send({ type: 'move', id: move.id, ply }));
  }

  return {
    geometry,
    cells,
    moves,
    lastMove: pending ? { from: pending.drop ? null : pending.from, to: pending.to } : (board?.lastMove ?? null),
    checks: board?.checks ?? [],
    hill: game.config.variant === 'koth' ? geometry.hill : [],
    onMove,
    drops,
    dropKind: dropKind && drops.has(dropKind) ? dropKind : null,
    setDropKind,
    dropMove: (kind: PieceKind, square: number) => {
      const move = moves.find((m) => m.drop === kind && m.to === square);
      if (move) onMove(move);
    },
  };
}
