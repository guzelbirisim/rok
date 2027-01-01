import { type BoardCell, decodeBoard, type Geometry, geometryOf, type PieceKind, shapeOf, type ViewMove } from '@rok/rules/chaos';
import type { ChaosDuelView, ChaosFfaView } from '@rok/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChaosPremove } from '@/boards/ChaosBoard';
import { playSound } from '@/lib/sound';
import { usePremoveQueue } from '@/stores/premoves';
import { useSettings } from '@/stores/settings';
import { usePendingWrite } from '../modes/shared/pendingWrite';
import { applyLocally } from './moveInput';
import { matchPremove, pocketAfter, premoveCandidates, premovedCells } from './premove';

const NO_MOVES: readonly ViewMove[] = [];

/** What a Chaos game view needs to draw and play the board. */
export interface ChaosPlay {
  geometry: Geometry;
  /** The board shown now, with our unconfirmed move applied. */
  cells: readonly BoardCell[];
  /** Legal moves now, or premove candidates while another army moves or our own move is on its way. */
  moves: readonly ViewMove[];
  lastMove: { from: number | null; to: number | null } | null;
  checks: readonly number[];
  hill: readonly number[];
  onMove: (move: ViewMove) => void;
  /** Crazyhouse: squares each pocket kind can drop on now (or be premoved to). */
  drops: ReadonlyMap<PieceKind, readonly number[]>;
  /** The pocket piece picked for a drop. */
  dropKind: PieceKind | null;
  setDropKind: (kind: PieceKind | null) => void;
  dropMove: (kind: PieceKind, square: number) => void;
  /** The queued premoves for `<ChaosBoard premove />`. */
  premove: ChaosPremove;
}

export type MoveCommand = { type: 'move'; id: string; ply: number };

const pieceCount = (cells: readonly BoardCell[]) => cells.reduce((n, cell) => (cell && cell !== 'fog' ? n + 1 : n), 0);

/**
 * The board as this viewer plays it: the engine view decoded, our move shown before the server
 * confirms it, sounds as the game moves on, Crazyhouse drops picked from the pocket, and premoves
 * queued while another army moves (one played each time our turn comes if it's still legal). Both views
 * run it with the session's `id`, so premoves queued in the full view stay through PiP and still play there.
 */
export function useChaosPlay(id: string, game: ChaosDuelView | ChaosFfaView, send: (command: MoveCommand) => Promise<boolean>): ChaosPlay {
  const board = game.board;
  const geometry = geometryOf(shapeOf(game.config));
  const decoded = useMemo(() => (board ? decodeBoard(geometry, board.board) : []), [board, geometry]);
  const { pending, run } = usePendingWrite<ViewMove>(game.ply);
  const [dropKind, setDropKind] = useState<PieceKind | null>(null);

  const army = game.you;
  const premovesOn = useSettings((s) => s.premoves);
  const stillIn = !!army && !!board && game.phase === 'play' && board.turn !== null && !board.armies.find((a) => a.id === army)?.out;
  const premoveOn = premovesOn && stillIn;
  const premoving = premoveOn && (pending !== null || board?.turn !== army);
  // Turning premoves off, being knocked out or the game ending forgets anything queued.
  const { queue, dropped, add, clear } = usePremoveQueue<ViewMove, ViewMove>(id, {
    on: premoveOn,
    ply: game.ply + (pending ? 1 : 0),
    decide: (premove) => {
      if (pending || !board || board.turn !== army) return { kind: 'wait' };
      const legal = matchPremove(premove, board.moves);
      return legal ? { kind: 'play', move: legal } : { kind: 'drop' };
    },
    play: (move) => {
      play(move);
      return true;
    },
  });

  const cells = useMemo(() => (pending && army ? applyLocally(decoded, pending, army) : decoded), [decoded, pending, army]);
  const premoved = useMemo(() => (army ? premovedCells(cells, queue, army) : cells), [cells, queue, army]);
  const candidates = useMemo(() => {
    if (!premoving || !board || !army) return NO_MOVES;
    const gone = pending ? [pending, ...queue] : queue;
    const armies = board.armies.map((a) => (a.id === army && a.pocket ? { ...a, pocket: pocketAfter(a.pocket, gone) } : a));
    return premoveCandidates(game.config, { armies, ply: board.ply }, premoved, army);
  }, [premoving, board, premoved, pending, queue, army, game.config]);
  const moves = premoving ? candidates : pending || !board ? NO_MOVES : board.moves;

  const drops = useMemo(() => {
    const map = new Map<PieceKind, number[]>();
    for (const move of moves) if (move.drop) map.set(move.drop, [...(map.get(move.drop) ?? []), move.to]);
    return map;
  }, [moves]);

  // Sounds for every move, ours included once the server confirms it. The board plays each capture's own sound.
  const previous = useRef({ ply: game.ply, count: pieceCount(decoded) });
  useEffect(() => {
    const before = previous.current;
    const count = pieceCount(decoded);
    previous.current = { ply: game.ply, count };
    if (game.ply <= before.ply || !board) return;
    if (board.checks.length > 0) playSound('check');
    else if (count >= before.count) playSound('move');
  }, [game.ply, decoded, board]);

  function play(move: ViewMove) {
    const ply = game.ply;
    run(move, () => send({ type: 'move', id: move.id, ply }));
  }

  function onMove(move: ViewMove) {
    setDropKind(null);
    if (!premoving) play(move);
    else if (add(move)) playSound('clack');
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
    premove: { queue, dropped, cells: premoved, clear },
  };
}
