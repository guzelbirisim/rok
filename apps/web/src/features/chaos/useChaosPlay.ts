import { type BoardCell, decodeBoard, type Geometry, geometryOf, type PieceKind, shapeOf, type ViewMove } from '@rok/rules/chaos';
import type { ChaosDuelView, ChaosFfaView } from '@rok/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChaosPremove } from '@/boards/ChaosBoard';
import { playSound } from '@/lib/sound';
import { useQueuedPremove } from '@/stores/premoves';
import { useSettings } from '@/stores/settings';
import { usePendingWrite } from '../modes/shared/pendingWrite';
import { applyLocally } from './moveInput';
import { matchPremove, premoveCandidates } from './premove';

const NO_MOVES: readonly ViewMove[] = [];

/** How long a premove that became illegal flashes red before it goes. */
const DROP_FLASH_MS = 450;

/** What a Chaos game view needs to draw and play the board. */
export interface ChaosPlay {
  geometry: Geometry;
  /** The board shown now, with our unconfirmed move applied. */
  cells: readonly BoardCell[];
  /** Legal moves now (premove candidates while another army moves); empty while our move is on its way. */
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
  /** The queued premove for `<ChaosBoard premove />`. */
  premove: ChaosPremove;
}

export type MoveCommand = { type: 'move'; id: string; ply: number };

const pieceCount = (cells: readonly BoardCell[]) => cells.reduce((n, cell) => (cell && cell !== 'fog' ? n + 1 : n), 0);

/**
 * The board as this viewer plays it: the engine view decoded, our move shown before the server
 * confirms it, sounds as the game moves on, Crazyhouse drops picked from the pocket, and one premove
 * queued while another army moves (played the moment our turn comes if it's still legal). Both views
 * run it with the session's `id`, so a premove queued in the full view stays through PiP and still plays there.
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
  const premoving = premoveOn && board?.turn !== army;
  // Turning premoves off, being knocked out or the game ending forgets anything queued.
  const [queued, setQueued] = useQueuedPremove<ViewMove>(id, premoveOn);
  const [dropped, setDropped] = useState<ViewMove | null>(null);

  const candidates = useMemo(
    () => (premoving && board && army ? premoveCandidates(game.config, board, decoded, army) : NO_MOVES),
    [premoving, board, decoded, army, game.config],
  );

  const cells = useMemo(() => (pending && army ? applyLocally(decoded, pending, army) : decoded), [decoded, pending, army]);
  const moves = pending || !board ? NO_MOVES : premoving ? candidates : board.moves;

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
    if (premoving) setQueued(move);
    else play(move);
  }

  // Our turn: play the queued premove at once if it's still legal, else drop it with a flash.
  const playRef = useRef(play);
  playRef.current = play;
  useEffect(() => {
    if (!queued || !board || board.turn !== army || pending) return;
    setQueued(null);
    const legal = matchPremove(queued, board.moves);
    if (legal) playRef.current(legal);
    else setDropped(queued);
  }, [queued, board, army, pending, setQueued]);

  useEffect(() => {
    if (!dropped) return;
    const timer = window.setTimeout(() => setDropped(null), DROP_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [dropped]);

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
    premove: { active: premoving, queued, dropped, cancel: () => setQueued(null) },
  };
}
