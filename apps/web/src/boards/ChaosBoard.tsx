import { useLingui } from '@lingui/react/macro';
import {
  type ArmyId,
  type BoardCell,
  frameOf,
  type Geometry,
  PIECES,
  type PieceKind,
  type PieceOwner,
  squareAt,
  squareName,
  type ViewMove,
} from '@rok/rules/chaos';
import { XIcon } from 'lucide-react';
import { motion } from 'motion/react';
import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { bezelLabels, type Cell, displayCell, isDarkSquare } from '@/features/chaos/boardGeometry';
import { CANCEL, fogSquare, goToSquare, PICK_A_PIECE, PICK_A_PIECE_TITLE, pieceOnSquare, stopOnSquare } from '@/features/chaos/boardText';
import { ARMY_NAMES, PIECE_NAMES } from '@/features/chaos/labels';
import { canPickUp, type Selection, type TapResult, type Target, tap, targetsFor } from '@/features/chaos/moveInput';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { type ChaosChange, chaosChange } from './boardFx';
import { ChaosPieceArt } from './ChaosBoardPieces';
import { followPointer } from './followPointer';
import { BOARD_INK, BOARD_THEMES } from './themes';
import { useChangeFx } from './useChangeFx';

/** A pocket piece picked for a drop (Crazyhouse): where it may land and what happens there. */
export interface DropTargets {
  kind: PieceKind;
  owner: ArmyId;
  squares: readonly number[];
  onDrop: (square: number) => void;
  onCancel: () => void;
}

/** Draft: pieces on `squares` can be swapped with each other by tap or drag. */
export interface Arrange {
  squares: readonly number[];
  onSwap: (from: number, to: number) => void;
}

/** A premove queued while another army moves (`useChaosPlay().premove`). */
export interface ChaosPremove {
  /** True while it's another army's turn: moves picked now are queued, not played. */
  active: boolean;
  queued: ViewMove | null;
  /** A premove that just became illegal, flashed red. */
  dropped: ViewMove | null;
  cancel: () => void;
}

export interface ChaosBoardProps {
  geometry: Geometry;
  /** One cell per square (`decodeBoard`): a piece, empty, or hidden by fog. */
  cells: readonly BoardCell[];
  /** The army drawn at the bottom. */
  bottom: ArmyId;
  /** The viewer's legal moves; pieces with none can't be picked up. */
  moves?: readonly ViewMove[];
  onMove?: (move: ViewMove) => void;
  lastMove?: { from: number | null; to: number | null } | null;
  /** Kings in check. */
  checks?: readonly number[];
  /** King of the Hill's goal squares. */
  hill?: readonly number[];
  drop?: DropTargets | null;
  arrange?: Arrange;
  /** Premoves: tinted squares for the queued one; tap the piece again, tap elsewhere, right-click or Escape cancels it. */
  premove?: ChaosPremove;
  /** Squares covered as secret (another army's draft). */
  secret?: readonly number[];
  /** Cross board: content for each army's cut-away corner. */
  corners?: Partial<Record<ArmyId, ReactNode>>;
  /** Drawn over the squares, e.g. the out-of-time overlay. */
  overlay?: ReactNode;
  /** Vertical pixels used by everything else on screen; unset inherits `--board-reserve`. */
  reserve?: number;
  className?: string;
}

const NO_MOVES: readonly ViewMove[] = [];
const NONE: readonly number[] = [];
const CHECK: CSSProperties = {
  background: 'radial-gradient(circle, rgb(255 70 90 / 0.95) 0%, rgb(255 70 90 / 0.55) 40%, transparent 72%)',
};
const FOG: CSSProperties = {
  backgroundColor: '#3b3160',
  backgroundImage:
    'radial-gradient(circle at 28% 38%, rgb(255 255 255 / 0.13) 0 20%, transparent 22%), radial-gradient(circle at 66% 62%, rgb(255 255 255 / 0.1) 0 24%, transparent 26%), radial-gradient(circle at 48% 50%, rgb(255 255 255 / 0.06) 0 34%, transparent 36%)',
};
const SECRET: CSSProperties = {
  backgroundColor: '#2a2150',
  backgroundImage: 'repeating-linear-gradient(135deg, rgb(255 255 255 / 0.06) 0 6px, transparent 6px 12px)',
};
const HILL_RING = 'inset 0 0 0 3px rgb(255 225 77 / 0.9)';
/** Board8's premove colors. */
const PREMOVE_TINT = 'rgb(155 108 255 / 0.55)';
/** The queued premove's squares also get a ring, so they read on dark squares and under fog. */
const PREMOVE_RING = 'inset 0 0 0 3px rgb(155 108 255)';
const DROPPED_TINT = 'rgb(255 95 109 / 0.55)';
/** Every square a pocket piece can drop on glows, so drops read at a glance. */
const DROP_GLOW = 'rgb(190 255 60 / 0.38)';
const CHAIN_TINT = 'rgb(255 79 216 / 0.45)';
/** Pointer travel (px) before a press on a piece turns into a drag. */
const DRAG_SLOP = 6;

/** Which cut-away corner an army's badge sits in: the one past its back rank's right end. */
function cornerOf(geometry: Geometry, army: ArmyId, forward: readonly [number, number]): Cell {
  const a = displayCell(geometry, squareAt(army, 7, 0), forward);
  const b = displayCell(geometry, squareAt(army, 6, 0), forward);
  return { row: a.row + (a.row - b.row), col: a.col + (a.col - b.col) };
}

/** Bezel sizes for a board `width` px wide, the same proportions as Board8's. */
function bezelVars(width: number): CSSProperties {
  const w = width || 360;
  const px = (ratio: number, min: number, max: number) => `${Math.min(max, Math.max(min, Math.round(w * ratio)))}px`;
  return {
    '--bz-gutter': px(0.044, 10, 16),
    '--bz-border': px(0.011, 2, 4),
    '--bz-edge': px(0.026, 4, 10),
    '--bz-radius': px(0.038, 8, 14),
    '--bz-inner-radius': px(0.022, 4, 8),
    '--bz-coords': px(0.028, 7, 10),
  } as CSSProperties;
}

const ownerOf = (cell: BoardCell | undefined): PieceOwner | null => (cell && cell !== 'fog' ? cell.army : null);

interface Drag {
  from: number;
  x: number;
  y: number;
}

/**
 * The Chaos board: 8x8 for duels, the cross for free-for-all. Renders the engine's per-viewer board
 * (fog squares stay covered, knocked-out armies are grey stones), takes moves from the engine's legal
 * moves, and moves by tap or drag. Draughts chains are tapped one jump at a time.
 */
export function ChaosBoard({
  geometry,
  cells,
  bottom,
  moves = NO_MOVES,
  onMove,
  lastMove,
  checks = NONE,
  hill = NONE,
  drop,
  arrange,
  premove,
  secret = NONE,
  corners,
  overlay,
  reserve,
  className,
}: ChaosBoardProps) {
  const { t } = useLingui();
  const theme = BOARD_THEMES[useSettings((s) => s.boardTheme)];
  const animate = useSettings((s) => s.pieceAnimation);
  const [frameRef, frameBox] = useElementSize<HTMLDivElement>();
  const rootEl = useRef<HTMLDivElement | null>(null);
  const rootRef = useCallback(
    (el: HTMLDivElement | null) => {
      rootEl.current = el;
      frameRef(el);
    },
    [frameRef],
  );
  const [measureGrid, grid] = useElementSize<HTMLDivElement>();
  const gridEl = useRef<HTMLDivElement | null>(null);
  const gridRef = useCallback(
    (el: HTMLDivElement | null) => {
      gridEl.current = el;
      measureGrid(el);
    },
    [measureGrid],
  );
  const squarePx = grid.width / geometry.width;
  const forward = frameOf(bottom).forward;
  const eightByEight = geometry.shape === '8x8';
  const [selection, setSelection] = useState<Selection | null>(null);
  const [promotion, setPromotion] = useState<ViewMove[] | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const stopGesture = useRef<(() => void) | null>(null);
  useEffect(() => () => stopGesture.current?.(), []);

  const queued = premove?.queued ?? null;
  const cancelPremove = premove?.cancel;
  useEffect(() => {
    if (!queued || !cancelPremove) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelPremove();
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [queued, cancelPremove]);

  // A new position clears any half-made move.
  const [shown, setShown] = useState({ moves, cells });
  if (shown.moves !== moves || shown.cells !== cells) {
    setShown({ moves, cells });
    setSelection(null);
    setPromotion(null);
  }

  // A new board that is exactly `lastMove` played (live, or one step forward in a replay) gets its capture blasts
  // (one big one for an Atomic explosion), capture sound and promotion arc.
  const [shownCells, setShownCells] = useState<{ cells: readonly BoardCell[]; change: ChaosChange | null; nonce: number }>({
    cells,
    change: null,
    nonce: 0,
  });
  if (shownCells.cells !== cells) {
    const change = lastMove ? chaosChange(shownCells.cells, cells, lastMove, (kind) => PIECES[kind].value) : null;
    setShownCells({ cells, change, nonce: shownCells.nonce + 1 });
  }
  const fx = useChangeFx(shownCells.nonce, shownCells.change, {
    squareEl: (square) => gridEl.current?.querySelector(`[data-square="${square}"]`) ?? null,
    board: () => rootEl.current,
    art: ({ piece }) => ({
      piece: <ChaosPieceArt kind={piece.kind} owner={piece.owner} px={squarePx} />,
      pawn: <ChaosPieceArt kind={piece.kind === 'd' ? 'm' : 'p'} owner={piece.owner} px={squarePx} />,
    }),
  });

  const arranging = !!arrange;
  const arrangeSet = useMemo(() => new Set(arrange?.squares ?? NONE), [arrange]);
  const secretSet = useMemo(() => new Set(secret), [secret]);
  const checkSet = useMemo(() => new Set(checks), [checks]);
  const hillSet = useMemo(() => new Set(hill), [hill]);
  const layout = useMemo(
    () => geometry.squares.map((square) => ({ square, cell: displayCell(geometry, square, forward) })),
    [geometry, forward],
  );

  const targets: Target[] = useMemo(() => {
    if (drop) return drop.squares.map((square) => ({ square, capture: false }));
    if (arranging) {
      if (!selection) return [];
      return [...arrangeSet].filter((sq) => sq !== selection.from).map((square) => ({ square, capture: false }));
    }
    return targetsFor(moves, selection);
  }, [drop, arranging, arrangeSet, moves, selection]);
  const targetMap = useMemo(() => new Map(targets.map((t) => [t.square, t])), [targets]);

  const pickable = (square: number) => {
    if (drop) return false;
    if (arranging) {
      const cell = cells[square];
      return arrangeSet.has(square) && !!cell && cell !== 'fog';
    }
    return !!onMove && canPickUp(moves, square);
  };

  function apply(result: TapResult) {
    switch (result.kind) {
      case 'select':
      case 'continue':
        setSelection(result.selection);
        return;
      case 'clear':
        setSelection(null);
        return;
      case 'play':
        setSelection(null);
        onMove?.(result.move);
        return;
      case 'promote':
        setSelection(null);
        setPromotion(result.choices);
    }
  }

  function tapSquare(square: number, from = selection) {
    if (promotion) return;
    if (drop) {
      if (drop.squares.includes(square)) drop.onDrop(square);
      else drop.onCancel();
      return;
    }
    if (arrange) {
      if (from && arrangeSet.has(square) && square !== from.from) {
        setSelection(null);
        arrange.onSwap(from.from, square);
        return;
      }
      setSelection(pickable(square) && from?.from !== square ? { from: square, path: [] } : null);
      return;
    }
    if (!onMove) return;
    // Tapping the queued piece again, or anywhere that isn't a move, cancels a premove.
    if (queued && !from && square === queued.from) {
      premove?.cancel();
      setSelection(null);
      return;
    }
    const result = tap(moves, from, square);
    if (queued && result.kind === 'clear') premove?.cancel();
    apply(result);
  }

  function squareUnder(x: number, y: number): number | null {
    for (const el of document.elementsFromPoint(x, y)) {
      if (el instanceof HTMLElement && el.dataset.square !== undefined && gridEl.current?.contains(el)) {
        return Number(el.dataset.square);
      }
    }
    return null;
  }

  function onPointerDown(event: ReactPointerEvent, square: number) {
    if (event.button !== 0 || stopGesture.current) return;
    // Taps on targets (and chain steps) finish on release; only own pieces can be dragged.
    const draggable = pickable(square) && !(selection?.path.length && targetMap.has(square));
    event.preventDefault();
    const start = { x: event.clientX, y: event.clientY };
    let moved = false;
    const done = () => {
      stopGesture.current = null;
      setDrag(null);
    };
    const stop = followPointer(window, event.pointerId, {
      move(e) {
        if (!draggable) return;
        if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_SLOP) return;
        if (!moved) setSelection({ from: square, path: [] });
        moved = true;
        setDrag({ from: square, x: e.clientX, y: e.clientY });
      },
      end(e) {
        done();
        if (!moved) {
          tapSquare(square);
          return;
        }
        const to = squareUnder(e.clientX, e.clientY);
        // Dropped back where it started: keep it picked up for a tap.
        if (to === null || to === square) return;
        tapSquare(to, { from: square, path: [] });
      },
      cancel: done,
    });
    stopGesture.current = () => {
      stop();
      done();
    };
  }

  const { files, ranks } = eightByEight ? bezelLabels(forward) : { files: [], ranks: [] };
  const lastFrom = lastMove?.from ?? null;
  const lastTo = lastMove?.to ?? null;
  const slideFrom = animate && lastFrom !== null && lastTo !== null ? displayCell(geometry, lastFrom, forward) : null;
  const slideTo = slideFrom && lastTo !== null ? displayCell(geometry, lastTo, forward) : null;
  const chain = new Set(selection?.path ?? NONE);
  const premoveSquares = (move: ViewMove | null | undefined) => (move ? [move.from, move.to] : NONE);
  const queuedSet = new Set(premoveSquares(queued));
  const droppedSet = new Set(premoveSquares(premove?.dropped));
  function onRightClick(e: ReactMouseEvent) {
    if (!premove?.active && !queued) return;
    e.preventDefault();
    premove?.cancel();
    setSelection(null);
  }

  const squares = (
    <div
      ref={gridRef}
      data-chaos-board
      className="relative grid size-full"
      style={{ gridTemplateColumns: `repeat(${geometry.width}, 1fr)`, gridTemplateRows: `repeat(${geometry.height}, 1fr)` }}
    >
      {layout.map(({ square, cell }) => {
        const content = cells[square] ?? null;
        const fog = content === 'fog';
        const piece = fog ? null : content;
        const dark = isDarkSquare(geometry.width, square);
        const picked = selection?.from === square;
        const target = targetMap.get(square);
        const isLast = square === lastFrom || square === lastTo;
        const hidden = secretSet.has(square);
        const overlayTint = picked
          ? premove?.active
            ? PREMOVE_TINT
            : theme.selected
          : queuedSet.has(square)
            ? PREMOVE_TINT
            : droppedSet.has(square)
              ? DROPPED_TINT
              : chain.has(square)
                ? CHAIN_TINT
                : isLast
                  ? theme.lastMove
                  : null;
        const style: CSSProperties = {
          gridRow: cell.row + 1,
          gridColumn: cell.col + 1,
          backgroundColor: dark ? theme.dark : theme.light,
          boxShadow: [
            queuedSet.has(square) && PREMOVE_RING,
            overlayTint && `inset 0 0 0 999px ${overlayTint}`,
            hillSet.has(square) && HILL_RING,
            `inset 0 -2px 0 ${dark ? theme.darkShade : theme.lightShade}`,
          ]
            .filter(Boolean)
            .join(', '),
          ...(fog ? FOG : hidden ? SECRET : null),
        };
        const slide = slideFrom && slideTo && piece && square === lastTo;
        const name = squareName(geometry, square);
        return (
          <button
            key={square}
            type="button"
            data-square={square}
            tabIndex={onMove || arrange || drop ? 0 : -1}
            aria-label={
              fog
                ? t(fogSquare(name))
                : piece
                  ? t(pieceOnSquare(t(ARMY_NAMES[piece.army]), t(PIECE_NAMES[piece.kind]), name))
                  : target
                    ? t(target.stop ? stopOnSquare(name) : goToSquare(name))
                    : name
            }
            style={style}
            className={cn(
              'relative outline-none focus-visible:z-20 focus-visible:ring-4 focus-visible:ring-ring',
              !onMove && !arrange && !drop && 'cursor-default',
            )}
            onPointerDown={(e) => onPointerDown(e, square)}
            onClick={(e) => e.detail === 0 && tapSquare(square)}
            onContextMenu={onRightClick}
          >
            {checkSet.has(square) && <span className="absolute inset-0 animate-pulse" style={CHECK} />}
            {piece && !hidden && (
              <motion.div
                key={slide ? `${lastFrom}-${square}` : square}
                className={cn(
                  'pointer-events-none relative size-full',
                  drag?.from === square && 'opacity-30',
                  fx.arriving.has(String(square)) && 'opacity-0',
                )}
                initial={slide ? { x: `${(slideFrom.col - slideTo.col) * 100}%`, y: `${(slideFrom.row - slideTo.row) * 100}%` } : false}
                animate={{ x: 0, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                style={{ zIndex: slide ? 2 : 1 }}
              >
                <ChaosPieceArt kind={piece.kind} owner={piece.army} px={squarePx} />
              </motion.div>
            )}
            {drop && target && (
              <span className="pointer-events-none absolute inset-0 motion-safe:animate-pulse" style={{ background: DROP_GLOW }} />
            )}
            {target && (
              <span
                className={cn(
                  'pointer-events-none absolute inset-0 z-10 m-auto rounded-full',
                  target.stop
                    ? 'size-[70%] border-[3px] border-dashed'
                    : piece || target.capture
                      ? 'size-full ring-[3px] ring-inset'
                      : 'size-[30%]',
                )}
                style={
                  target.stop
                    ? { borderColor: theme.moveDot }
                    : piece || target.capture
                      ? ({ '--tw-ring-color': theme.moveDot } as CSSProperties)
                      : { backgroundColor: theme.moveDot }
                }
              />
            )}
          </button>
        );
      })}
      {drag && <DragGhost drag={drag} cell={cells[drag.from]} px={squarePx} />}
      {fx.layer}
      {overlay}
    </div>
  );

  const picker = promotion && (
    <PromotionPicker
      choices={promotion}
      owner={ownerOf(cells[promotion[0]!.from]) ?? bottom}
      onPick={(move) => {
        setPromotion(null);
        onMove?.(move);
      }}
      onCancel={() => setPromotion(null)}
    />
  );

  if (!eightByEight) {
    return (
      <div
        style={
          {
            ...(reserve === undefined ? {} : { '--board-reserve': `${reserve}px` }),
            background: theme.frame,
            border: `4px solid ${BOARD_INK}`,
            boxShadow: `0 6px 0 ${theme.frameEdge}, 0 6px 0 4px ${BOARD_INK}, 0 24px 40px -20px rgb(0 0 0 / 0.6), inset 0 2px 0 rgb(255 255 255 / 0.12)`,
          } as CSSProperties
        }
        tabIndex={-1}
        ref={rootRef}
        className={cn('board-fit relative mx-auto aspect-square touch-none select-none rounded-[22px] p-2 outline-none', className)}
      >
        {squares}
        {corners &&
          (Object.entries(corners) as [ArmyId, ReactNode][]).map(([army, content]) => {
            const { row, col } = cornerOf(geometry, army, forward);
            return (
              <div
                key={army}
                className="absolute size-[calc((100%-16px)*3/14)] p-[2%]"
                style={{
                  top: row < 7 ? 8 : undefined,
                  bottom: row >= 7 ? 8 : undefined,
                  left: col < 7 ? 8 : undefined,
                  right: col >= 7 ? 8 : undefined,
                }}
              >
                {content}
              </div>
            );
          })}
        {picker}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      style={
        {
          ...(reserve === undefined ? {} : { '--board-reserve': `${reserve}px` }),
          paddingBottom: 'calc(var(--bz-edge) + var(--bz-border))',
          ...bezelVars(frameBox.width),
        } as CSSProperties
      }
      tabIndex={-1}
      className={cn('board-fit relative mx-auto aspect-square touch-none select-none outline-none', className)}
    >
      <div
        className="relative mx-auto aspect-square h-full"
        style={{
          padding: 'var(--bz-gutter)',
          border: `var(--bz-border) solid ${BOARD_INK}`,
          borderRadius: 'var(--bz-radius)',
          background: theme.frame,
          boxShadow: `0 var(--bz-edge) 0 ${theme.frameEdge}, 0 var(--bz-edge) 0 var(--bz-border) ${BOARD_INK}, 0 24px 40px -20px rgb(0 0 0 / 0.6), inset 0 2px 0 rgb(255 255 255 / 0.12)`,
        }}
      >
        <div
          aria-hidden
          className="absolute left-0 grid grid-rows-8"
          style={{ ...COORDS, color: theme.coords, top: 'var(--bz-gutter)', bottom: 'var(--bz-gutter)', width: 'var(--bz-gutter)' }}
        >
          {ranks.map((r) => (
            <span key={r} className="flex items-center justify-center">
              {r}
            </span>
          ))}
        </div>
        <div
          aria-hidden
          className="absolute bottom-0 grid grid-cols-8"
          style={{ ...COORDS, color: theme.coords, left: 'var(--bz-gutter)', right: 'var(--bz-gutter)', height: 'var(--bz-gutter)' }}
        >
          {files.map((f) => (
            <span key={f} className="flex items-center justify-center">
              {f}
            </span>
          ))}
        </div>
        <div className="relative size-full overflow-hidden" style={{ borderRadius: 'var(--bz-inner-radius)', boxShadow: theme.glow }}>
          {squares}
        </div>
      </div>
      {picker}
    </div>
  );
}

const COORDS: CSSProperties = { fontWeight: 800, fontSize: 'var(--bz-coords)', lineHeight: 1 };

/** The dragged piece, following the pointer in screen coordinates. */
function DragGhost({ drag, cell, px }: { drag: Drag; cell: BoardCell | undefined; px: number }) {
  if (!cell || cell === 'fog') return null;
  // On the body: a transformed ancestor would turn `fixed` into "relative to that ancestor".
  return createPortal(
    <div
      className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 drop-shadow-lg"
      style={{ left: drag.x, top: drag.y, width: px * 1.15, height: px * 1.15 }}
    >
      <ChaosPieceArt kind={cell.kind} owner={cell.army} px={px} />
    </div>,
    document.body,
  );
}

/** "Pick a piece!" for promotions, with whatever the variant allows (Antichess adds the king). */
function PromotionPicker({
  choices,
  owner,
  onPick,
  onCancel,
}: {
  choices: ViewMove[];
  owner: PieceOwner;
  onPick: (move: ViewMove) => void;
  onCancel: () => void;
}) {
  const { t } = useLingui();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(PICK_A_PIECE)}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      onClick={(e) => e.target === e.currentTarget && onCancel()}
      className="absolute inset-0 z-40 grid place-items-center rounded-2xl bg-background/70 backdrop-blur-[3px] animate-in fade-in-0"
    >
      <div className="flex w-[88%] max-w-md flex-col items-center gap-3">
        <span className="font-display text-xl [text-shadow:0_2px_0_rgb(0_0_0/0.3)] sm:text-2xl">{t(PICK_A_PIECE_TITLE)}</span>
        <div className="flex w-full justify-center gap-[3%]">
          {choices.map((move, i) => (
            <button
              key={move.id}
              ref={i === 0 ? first : undefined}
              type="button"
              aria-label={t(PIECE_NAMES[move.promotion!])}
              onClick={() => onPick(move)}
              className="press-3d arcade-edge aspect-square w-[20%] rounded-[22%] bg-[linear-gradient(160deg,#fff_0%,#e7e3ff_100%)] p-[3%] outline-none [--press-edge:#9c87f0] focus-visible:ring-4 focus-visible:ring-ring"
            >
              <ChaosPieceArt kind={move.promotion!} owner={owner} />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1.5 font-display text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60"
        >
          <XIcon className="size-4" /> {t(CANCEL)}
        </button>
      </div>
    </div>
  );
}
