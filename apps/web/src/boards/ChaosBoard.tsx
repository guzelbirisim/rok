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
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { bezelLabels, type Cell, displayCell, isDarkSquare } from '@/features/chaos/boardGeometry';
import { CANCEL, fogSquare, goToSquare, PICK_A_PIECE, PICK_A_PIECE_TITLE, pieceOnSquare, stopOnSquare } from '@/features/chaos/boardText';
import { ARMY_NAMES, PIECE_NAMES } from '@/features/chaos/labels';
import { canPickUp, type Selection, type TapResult, type Target, tap, targetsFor } from '@/features/chaos/moveInput';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { type PremoveQueueControl, useShownAhead } from '@/stores/premoves';
import { useSettings } from '@/stores/settings';
import { ArrowLayer } from './ArrowLayer';
import { captureHint, DROPPED_TINT, moveHint, PREMOVE_TINT } from './boardDrawing';
import { type ChaosChange, chaosChange } from './boardFx';
import { ChaosPieceArt } from './ChaosBoardPieces';
import { BOARD_INK, BOARD_THEMES, squareLook } from './themes';
import { useBoardDrawing } from './useBoardDrawing';
import { useChangeFx } from './useChangeFx';
import { DraggedPiece, HoverFrame, usePieceDrag } from './usePieceDrag';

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

/** Premoves queued while another army moves (`useChaosPlay().premove`); `onMove` adds them. */
export interface ChaosPremove extends Pick<PremoveQueueControl<ViewMove>, 'queue' | 'dropped' | 'clear'> {
  /** The board as if the queued premoves had been played. */
  cells: readonly BoardCell[];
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
  /** Premoves, each shown as if played on red squares; right-click, Escape or a touch elsewhere cancels them all. */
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
const NO_PREMOVES: readonly ViewMove[] = [];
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
/** Every square a pocket piece can drop on glows, so drops read at a glance. */
const DROP_GLOW = 'rgb(190 255 60 / 0.38)';
const CHAIN_TINT = 'rgb(255 79 216 / 0.45)';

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

  const queue = premove?.queue ?? NO_PREMOVES;
  // Effects and sounds follow the real board (`cells`); this is what's drawn and picked up from.
  const drawn = premove?.cells ?? cells;
  useEffect(() => {
    if (!premove?.queue.length) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') premove.clear();
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [premove]);

  // A new position clears any half-made move, except a piece that can still be picked up: another army moving
  // shouldn't put down a piece you're about to premove.
  const [shown, setShown] = useState({ moves, cells });
  if (shown.moves !== moves || shown.cells !== cells) {
    setShown({ moves, cells });
    if (selection && (selection.path.length > 0 || !canPickUp(moves, selection.from))) setSelection(null);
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
  const squareAtCell = useMemo(() => new Map(layout.map(({ square, cell }) => [`${cell.col},${cell.row}`, String(square)])), [layout]);

  const position = useMemo(
    () => cells.map((cell) => (cell === null || cell === 'fog' ? (cell ?? '') : `${cell.army}${cell.kind}`)).join(),
    [cells],
  );
  const held = usePieceDrag({
    board: () => gridEl.current,
    onDrop: (fromSquare, toSquare, again) => {
      const from = Number(fromSquare);
      if (toSquare === fromSquare) {
        if (!again) return;
        setSelection(null);
        // Without a right button, tapping a premoved piece twice cancels too.
        if (drawing.byTouch() && queue.some((m) => m.to === from)) premove?.clear();
        return;
      }
      const to = Number(toSquare);
      const picked = { from, path: [] };
      // Dropped where it can't go, the piece goes back and stays picked up.
      if (toSquare !== null && (arranging ? arrangeSet.has(to) : targetsFor(moves, picked).some((t) => t.square === to)))
        tapSquare(to, picked);
    },
    onCancel: () => setSelection(null),
  });
  const drawing = useBoardDrawing({
    columns: geometry.width,
    rows: geometry.height,
    squareAt: (col, row) => squareAtCell.get(`${col},${row}`) ?? null,
    position,
    onRightPress: () => {
      setSelection(null);
      if (queue.length === 0) return false;
      premove?.clear();
      return true;
    },
  });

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
    const result = tap(moves, from, square);
    // Without a right button, tapping anywhere that isn't a move cancels the premoves.
    if (result.kind === 'clear' && drawing.byTouch()) premove?.clear();
    apply(result);
  }

  /** Pressing a square acts at once: it plays the picked up piece there, or picks up the piece on it. */
  function onPointerDown(event: ReactPointerEvent, square: number) {
    if (event.button !== 0 || promotion || held.active()) return;
    event.preventDefault();
    if (!pickable(square) || targetMap.has(square)) {
      tapSquare(square);
      return;
    }
    const again = selection?.from === square && selection.path.length === 0;
    setSelection({ from: square, path: [] });
    held.start(event, String(square), again);
  }

  const { files, ranks } = eightByEight ? bezelLabels(forward) : { files: [], ranks: [] };
  const lastFrom = lastMove?.from ?? null;
  const lastTo = lastMove?.to ?? null;
  const slideFrom = animate && lastFrom !== null && lastTo !== null ? displayCell(geometry, lastFrom, forward) : null;
  const slideTo = slideFrom && lastTo !== null ? displayCell(geometry, lastTo, forward) : null;
  const shownAhead = useShownAhead(
    lastTo === null ? null : `${lastFrom}-${lastTo}`,
    queue.map((m) => `${m.from}-${m.to}`),
  );
  const heldCell = held.drag && drawn[Number(held.drag.from)];
  const chain = new Set(selection?.path ?? NONE);
  const dropped = premove?.dropped;
  const queuedSet = new Set(queue.flatMap((m) => [m.from, m.to]));
  const droppedSet = new Set(dropped ? [dropped.from, dropped.to] : NONE);

  const squares = (
    <div
      ref={gridRef}
      data-chaos-board
      className="relative grid size-full"
      style={{ gridTemplateColumns: `repeat(${geometry.width}, 1fr)`, gridTemplateRows: `repeat(${geometry.height}, 1fr)` }}
      {...drawing.handlers}
    >
      {layout.map(({ square, cell }) => {
        const content = drawn[square] ?? null;
        const fog = content === 'fog';
        const piece = fog ? null : content;
        const dark = isDarkSquare(geometry.width, square);
        const picked = selection?.from === square;
        const target = targetMap.get(square);
        const isLast = square === lastFrom || square === lastTo;
        const hidden = secretSet.has(square);
        const overlayTint =
          drawing.highlights[square] ??
          (picked
            ? theme.highlight
            : droppedSet.has(square)
              ? DROPPED_TINT
              : queuedSet.has(square)
                ? PREMOVE_TINT
                : chain.has(square)
                  ? CHAIN_TINT
                  : isLast
                    ? theme.highlight
                    : null);
        const style: CSSProperties = {
          gridRow: cell.row + 1,
          gridColumn: cell.col + 1,
          ...squareLook(theme, dark),
          boxShadow: [
            overlayTint && `inset 0 0 0 999px ${overlayTint}`,
            hillSet.has(square) && HILL_RING,
            `inset 0 -2px 0 ${dark ? theme.darkShade : theme.lightShade}`,
          ]
            .filter(Boolean)
            .join(', '),
          ...(fog ? FOG : hidden ? SECRET : null),
        };
        const slide = !shownAhead && slideFrom && slideTo && piece && square === lastTo && held.dropped !== `${lastFrom}-${lastTo}`;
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
          >
            {checkSet.has(square) && <span className="absolute inset-0 animate-pulse" style={CHECK} />}
            {piece && !hidden && (
              <motion.div
                key={slide ? `${lastFrom}-${square}` : square}
                className={cn(
                  'pointer-events-none relative size-full',
                  (fx.arriving.has(String(square)) || held.drag?.from === String(square)) && 'opacity-0',
                )}
                initial={slide ? { x: `${(slideFrom.col - slideTo.col) * 100}%`, y: `${(slideFrom.row - slideTo.row) * 100}%` } : false}
                animate={{ x: 0, y: 0 }}
                transition={{ duration: 0.18, ease: 'easeInOut' }}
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
                  'pointer-events-none absolute inset-0 z-10',
                  target.stop && 'm-auto size-[70%] rounded-full border-[3px] border-dashed',
                )}
                style={
                  target.stop
                    ? { borderColor: theme.moveDot }
                    : piece || target.capture
                      ? captureHint(theme.moveDot)
                      : moveHint(theme.moveDot)
                }
              />
            )}
            {held.drag?.over === String(square) && <HoverFrame px={squarePx} />}
          </button>
        );
      })}
      <ArrowLayer
        arrows={drawing.arrows}
        columns={geometry.width}
        rows={geometry.height}
        cellOf={(square) => {
          const cell = displayCell(geometry, Number(square), forward);
          return { x: cell.col, y: cell.row };
        }}
      />
      {held.drag && heldCell && heldCell !== 'fog' && (
        <DraggedPiece drag={held.drag} px={squarePx}>
          <ChaosPieceArt kind={heldCell.kind} owner={heldCell.army} px={squarePx} />
        </DraggedPiece>
      )}
      {fx.layer}
      {overlay}
    </div>
  );

  const picker = promotion && (
    <PromotionPicker
      choices={promotion}
      owner={ownerOf(drawn[promotion[0]!.from]) ?? bottom}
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
