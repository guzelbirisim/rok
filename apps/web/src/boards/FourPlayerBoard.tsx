import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { FourArmy, FourPiece, FourPieceType } from '@rok/shared';
import { motion } from 'motion/react';
import { type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { defaultPieces } from 'react-chessboard';
import { ARMY_NAMES } from '@/features/modes/fourplayer/names';
import { playSound } from '@/lib/sound';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { type PremoveQueueControl, useShownAhead } from '@/stores/premoves';
import { useSettings } from '@/stores/settings';
import { ArrowLayer } from './ArrowLayer';
import { captureHint, DROPPED_TINT, moveHint, PREMOVE_TINT } from './boardDrawing';
import { type FourChange, fourChange } from './boardFx';
import {
  ARMY_COLORS,
  CORNER_OF_SIDE,
  type Corner,
  DEAD_COLOR,
  displayCell,
  isDark,
  parseUci,
  type Side,
  SQUARE_NAMES,
  sidesFor,
} from './fourPlayerGeometry';
import { PromotionDialog, type PromotionPiece } from './PromotionDialog';
import { MIN_CHESSNUT_SQUARE } from './pieces';
import { BOARD_INK, BOARD_THEMES, squareLook } from './themes';
import { useBoardDrawing } from './useBoardDrawing';
import { useChangeFx } from './useChangeFx';
import { DraggedPiece, HoverFrame, usePieceDrag } from './usePieceDrag';

/** A move queued while other armies are on turn. */
export interface FourPremove {
  from: string;
  to: string;
}

/** Everything the board needs to queue, show and cancel premoves (`useFourPremove`). */
export interface FourPremoveControl extends PremoveQueueControl<FourPremove> {
  /** Where each of the player's pieces could be premoved; empty while it's their turn or premoves are off. */
  targets: readonly FourPremove[];
  /** The board as if the queued premoves had been played. */
  pieces: readonly FourPiece[];
}

export interface FourPlayerBoardProps {
  pieces: readonly FourPiece[];
  /** The army drawn at the bottom (the viewer's). */
  bottom?: FourArmy;
  /** UCI moves the viewer may play now; pieces with none can't be picked up. */
  legalMoves?: readonly string[];
  onMove?: (uci: string) => void;
  /**
   * Premoves: while others are on turn the player can queue moves, each shown as if played on red squares.
   * Right-click or Escape cancels them all; so does tapping elsewhere by touch.
   */
  premove?: FourPremoveControl;
  lastMove?: { from: string; to: string } | null;
  /** Armies whose king glows red. */
  checked?: readonly FourArmy[];
  /** The finished game drawn on the board: the fallen king red, the winners' kings gold. */
  endMarks?: readonly FourEndMark[];
  /** Content for each army's cut-away corner (scores, status). */
  corners?: Partial<Record<FourArmy, ReactNode>>;
  /** Vertical pixels used by everything else on screen; the board fills the rest. Unset: inherit `--board-reserve`. */
  reserve?: number;
  className?: string;
}

export interface FourEndMark {
  square: string;
  tone: 'loss' | 'win';
}

/** Shared empties: a new array each render would look like a new position and clear the selection forever. */
export const NO_MOVES: readonly string[] = [];
const NO_ARMIES: readonly FourArmy[] = [];
const CHECK: CSSProperties = {
  background: 'radial-gradient(circle, rgb(255 70 90 / 0.95) 0%, rgb(255 70 90 / 0.55) 40%, transparent 72%)',
};
// The end glows of BoardEndMarks.
const END_GLOW: Record<FourEndMark['tone'], CSSProperties> = {
  loss: {
    background: 'radial-gradient(circle, rgb(255 59 107 / 0.85) 0%, rgb(255 59 107 / 0.45) 45%, transparent 75%)',
    boxShadow: 'inset 0 0 0 3px rgb(255 59 107)',
  },
  win: {
    background: 'radial-gradient(circle, rgb(255 225 77 / 0.8) 0%, rgb(255 225 77 / 0.35) 45%, transparent 75%)',
    boxShadow: 'inset 0 0 0 3px rgb(255 225 77)',
  },
};
const CORNER_CLASS: Record<Corner, string> = {
  'top-left': 'top-2 left-2',
  'top-right': 'top-2 right-2',
  'bottom-left': 'bottom-2 left-2',
  'bottom-right': 'bottom-2 right-2',
};
const PIECE_NAMES: Record<FourPieceType, MessageDescriptor> = {
  p: msg({ message: 'pawn', context: 'piece in a sentence' }),
  n: msg({ message: 'knight', context: 'piece in a sentence' }),
  b: msg({ message: 'bishop', context: 'piece in a sentence' }),
  r: msg({ message: 'rook', context: 'piece in a sentence' }),
  q: msg({ message: 'queen', context: 'piece in a sentence' }),
  k: msg({ message: 'king', context: 'piece in a sentence' }),
};

// The white Chessnut pieces as text, so each army can be filled with its own color.
const CHESSNUT_WHITE = import.meta.glob<string>('../assets/pieces/chessnut/w*.svg', { eager: true, query: '?raw', import: 'default' });
const chessnutArt = new Map<string, string>();
function chessnutDataUrl(type: FourPieceType, fill: string): string {
  const key = `${type}${fill}`;
  let url = chessnutArt.get(key);
  if (!url) {
    const svg = CHESSNUT_WHITE[`../assets/pieces/chessnut/w${type.toUpperCase()}.svg`] ?? '';
    url = `data:image/svg+xml,${encodeURIComponent(svg.replaceAll('fill="#fff"', `fill="${fill}"`))}`;
    chessnutArt.set(key, url);
  }
  return url;
}

/**
 * One piece filled with its army color, or grey once the army is out. Four armies need recolorable art, so every
 * set but Classic draws Chessnut's shapes here (other sets only have two colors), unless `px` (the drawn size) is
 * under 30px: then react-chessboard's classic (MIT) art, which reads better small.
 */
export function FourPieceArt({ army, type, live = true, px }: { army: FourArmy; type: FourPieceType; live?: boolean; px?: number }) {
  const set = useSettings((s) => s.pieceSet);
  const fill = live ? ARMY_COLORS[army] : DEAD_COLOR;
  if (set !== 'classic' && !(px !== undefined && px > 0 && px < MIN_CHESSNUT_SQUARE))
    return <img src={chessnutDataUrl(type, fill)} alt="" draggable={false} className="block size-full" />;
  return defaultPieces[`w${type.toUpperCase()}`]?.({ fill, svgStyle: { display: 'block' } });
}

const PROMOTION_ORDER: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];
const NO_PREMOVES: readonly FourPremove[] = [];

interface PendingPromotion {
  from: string;
  to: string;
  army: FourArmy;
  choices: PromotionPiece[];
}

/**
 * The 160-square 4 Player Chess board: a 14x14 grid with cut corners, turned so `bottom` sits at the
 * bottom. Drag a piece, or tap it and then a dot. Grey pieces belong to armies that are out.
 */
export function FourPlayerBoard({
  pieces,
  bottom = 'red',
  legalMoves = NO_MOVES,
  onMove,
  premove,
  lastMove,
  checked = NO_ARMIES,
  endMarks,
  corners,
  reserve,
  className,
}: FourPlayerBoardProps) {
  const theme = BOARD_THEMES[useSettings((s) => s.boardTheme)];
  const { t } = useLingui();
  const squareLabel = (army: FourArmy, type: FourPieceType, square: string) => {
    const name = t(ARMY_NAMES[army]);
    const piece = t(PIECE_NAMES[type]);
    return t`${name} ${piece} on ${square}`;
  };
  const animate = useSettings((s) => s.pieceAnimation);
  const rootRef = useRef<HTMLDivElement>(null);
  const [gridRef, grid] = useElementSize<HTMLDivElement>();
  const squarePx = grid.width / 14;
  const [selected, setSelected] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<PendingPromotion | null>(null);

  // A new position that is exactly `lastMove` played (live, or one step forward in a replay) gets its capture blast,
  // capture sound and promotion arc.
  const [shownPieces, setShownPieces] = useState<{ pieces: readonly FourPiece[]; change: FourChange | null; nonce: number }>({
    pieces,
    change: null,
    nonce: 0,
  });
  if (shownPieces.pieces !== pieces) {
    const change = lastMove ? fourChange(shownPieces.pieces, pieces, lastMove) : null;
    setShownPieces({ pieces, change, nonce: shownPieces.nonce + 1 });
  }
  const fx = useChangeFx(shownPieces.nonce, shownPieces.change, {
    squareEl: (square) => rootRef.current?.querySelector(`[data-square="${square}"]`) ?? null,
    board: () => rootRef.current,
    art: ({ piece }) => ({
      piece: <FourPieceArt army={piece.army} type={piece.type} px={squarePx} />,
      pawn: <FourPieceArt army={piece.army} type="p" px={squarePx} />,
    }),
  });

  // Premoving: others are on turn and the player may queue a move by how the pieces move.
  const premoveTargets = premove?.targets;
  const premoving = !!onMove && !!premove && premove.targets.length > 0;
  const queue = premove?.queue ?? NO_PREMOVES;
  const dropped = premove?.dropped ?? null;
  const drawn = premove?.pieces ?? pieces;
  const bySquare = useMemo(() => new Map(drawn.map((p) => [p.square, p])), [drawn]);
  const moves = useMemo(
    () =>
      premoving && premoveTargets
        ? premoveTargets.map((t) => ({ ...t, promotion: null }))
        : legalMoves.flatMap((uci) => parseUci(uci) ?? []),
    [premoving, premoveTargets, legalMoves],
  );

  // A new position clears any half-made move, except a piece that can still be picked up: the others moving
  // shouldn't put down a piece you're about to premove.
  const [shownMoves, setShownMoves] = useState(legalMoves);
  if (shownMoves !== legalMoves) {
    setShownMoves(legalMoves);
    if (selected && !moves.some((m) => m.from === selected)) setSelected(null);
    setPromotion(null);
  }
  const targets = useMemo(() => new Set(selected ? moves.filter((m) => m.from === selected).map((m) => m.to) : []), [moves, selected]);
  const kingsInCheck = useMemo(
    () => new Set(pieces.filter((p) => p.type === 'k' && p.live && checked.includes(p.army)).map((p) => p.square)),
    [pieces, checked],
  );
  const glows = useMemo(() => new Map(endMarks?.map((m) => [m.square, m.tone])), [endMarks]);
  const cells = useMemo(() => SQUARE_NAMES.map((square) => ({ square, cell: displayCell(square, bottom)! })), [bottom]);
  const squareAt = useMemo(() => new Map(cells.map(({ square, cell }) => [`${cell.col},${cell.row}`, square])), [cells]);
  const sides = sidesFor(bottom);
  const lastFrom = lastMove ? displayCell(lastMove.from, bottom) : null;
  const lastTo = lastMove ? displayCell(lastMove.to, bottom) : null;
  const shownAhead = useShownAhead(
    lastMove ? `${lastMove.from}-${lastMove.to}` : null,
    queue.map((m) => `${m.from}-${m.to}`),
  );
  const position = useMemo(() => pieces.map((p) => `${p.square}${p.army}${p.type}`).join(), [pieces]);
  const held = usePieceDrag({
    board: () => rootRef.current,
    onDrop: (from, to, again) => {
      if (to !== from) {
        // Dropped where it can't go, the piece goes back and stays picked up.
        if (to && moves.some((m) => m.from === from && m.to === to)) play(from, to);
        return;
      }
      if (!again) return;
      setSelected(null);
      // Without a right button, tapping a premoved piece twice cancels too.
      if (drawing.byTouch() && queue.some((m) => m.to === from)) premove?.clear();
    },
    onCancel: () => setSelected(null),
  });
  const drawing = useBoardDrawing({
    columns: 14,
    rows: 14,
    squareAt: (col, row) => squareAt.get(`${col},${row}`) ?? null,
    position,
    onRightPress: () => {
      setSelected(null);
      if (queue.length === 0) return false;
      premove?.clear();
      return true;
    },
  });

  useEffect(() => {
    if (!premove?.queue.length) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') premove.clear();
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [premove]);

  function play(from: string, to: string) {
    setSelected(null);
    if (premoving) {
      // A promotion becomes a queen.
      if (premove?.add({ from, to })) playSound('clack');
      return;
    }
    const options = moves.filter((m) => m.from === from && m.to === to);
    const army = bySquare.get(from)?.army;
    if (options.length > 1 && army) {
      const choices = PROMOTION_ORDER.filter((p) => options.some((m) => m.promotion === p));
      setPromotion({ from, to, army, choices });
      return;
    }
    onMove?.(`${from}${to}${options[0]?.promotion ?? ''}`);
  }

  const canPickUp = (square: string) => moves.some((m) => m.from === square);

  /** Keyboard: picks up, plays or puts down. */
  function tap(square: string) {
    if (promotion || !onMove) return;
    if (selected && targets.has(square)) play(selected, square);
    else setSelected(square !== selected && canPickUp(square) ? square : null);
  }

  /** Pressing a square acts at once: it plays the picked up piece there, or picks up the piece on it. */
  function onPointerDown(event: ReactPointerEvent, square: string) {
    if (event.button !== 0 || promotion || !onMove || held.active()) return;
    event.preventDefault();
    if (selected && targets.has(square)) play(selected, square);
    else if (canPickUp(square)) {
      setSelected(square);
      held.start(event, square, selected === square);
    } else {
      setSelected(null);
      if (drawing.byTouch()) premove?.clear();
    }
  }

  const heldPiece = held.drag && bySquare.get(held.drag.from);

  function squareTint(square: string): string | null {
    const highlight = drawing.highlights[square];
    if (highlight) return highlight;
    if (square === selected) return theme.highlight;
    if (dropped && (square === dropped.from || square === dropped.to)) return DROPPED_TINT;
    if (queue.some((m) => square === m.from || square === m.to)) return PREMOVE_TINT;
    if (square === lastMove?.from || square === lastMove?.to) return theme.highlight;
    return null;
  }

  return (
    <div
      style={
        {
          ...(reserve === undefined ? {} : { '--board-reserve': `${reserve}px` }),
          background: theme.frame,
          // The Board8 bezel look: ink border, a solid edge in the frame's darker color, then an ink outline under it.
          border: `4px solid ${BOARD_INK}`,
          boxShadow: `0 6px 0 ${theme.frameEdge}, 0 6px 0 4px ${BOARD_INK}, 0 24px 40px -20px rgb(0 0 0 / 0.6), inset 0 2px 0 rgb(255 255 255 / 0.12)`,
        } as CSSProperties
      }
      // Where the promotion dialog returns focus when nothing else had it.
      tabIndex={-1}
      ref={rootRef}
      className={cn('board-fit relative mx-auto aspect-square touch-none select-none rounded-[22px] p-2 outline-none', className)}
    >
      <div ref={gridRef} className="relative grid size-full grid-cols-14 grid-rows-14" {...drawing.handlers}>
        {cells.map(({ square, cell }) => {
          const piece = bySquare.get(square);
          const tint = squareTint(square);
          const glow = glows.get(square);
          const style: CSSProperties = {
            gridRow: cell.row + 1,
            gridColumn: cell.col + 1,
            ...squareLook(theme, isDark(square)),
            // Highlights, selection, premoves and last move are overlays on the square color, over the tile's bottom shade.
            boxShadow: [tint ? `inset 0 0 0 999px ${tint}` : null, `inset 0 -2px 0 ${isDark(square) ? theme.darkShade : theme.lightShade}`]
              .filter(Boolean)
              .join(', '),
          };
          const target = targets.has(square);
          const slide =
            animate &&
            !shownAhead &&
            piece &&
            square === lastMove?.to &&
            lastFrom &&
            lastTo &&
            held.dropped !== `${lastMove.from}-${lastMove.to}`;
          return (
            <button
              key={square}
              type="button"
              data-square={square}
              tabIndex={onMove ? 0 : -1}
              aria-label={piece ? squareLabel(piece.army, piece.type, square) : square}
              style={style}
              className={cn(
                'relative outline-none focus-visible:z-20 focus-visible:ring-4 focus-visible:ring-ring',
                !onMove && 'cursor-default',
              )}
              onPointerDown={(e) => onPointerDown(e, square)}
              // Presses are handled above; a click without one comes from the keyboard.
              onClick={(e) => e.detail === 0 && tap(square)}
            >
              {kingsInCheck.has(square) && !glow && <span className="absolute inset-0 animate-pulse" style={CHECK} />}
              {glow && <span className="absolute inset-0 rounded-[4px]" style={END_GLOW[glow]} />}
              {piece && (
                <motion.div
                  key={slide ? `${lastMove?.from}-${square}` : square}
                  className={cn(
                    'relative size-full',
                    !piece.live && 'opacity-70',
                    (fx.arriving.has(square) || held.drag?.from === square) && 'opacity-0',
                  )}
                  initial={slide ? { x: `${(lastFrom.col - lastTo.col) * 100}%`, y: `${(lastFrom.row - lastTo.row) * 100}%` } : false}
                  animate={{ x: 0, y: 0 }}
                  transition={{ duration: 0.18, ease: 'easeInOut' }}
                  style={{ zIndex: slide ? 2 : 1 }}
                >
                  <FourPieceArt army={piece.army} type={piece.type} live={piece.live} px={squarePx} />
                </motion.div>
              )}
              {target && (
                <span
                  className="pointer-events-none absolute inset-0 z-10"
                  style={piece ? captureHint(theme.moveDot) : moveHint(theme.moveDot)}
                />
              )}
              {held.drag?.over === square && <HoverFrame px={squarePx} />}
            </button>
          );
        })}
        <ArrowLayer
          arrows={drawing.arrows}
          columns={14}
          rows={14}
          cellOf={(square) => {
            const cell = displayCell(square, bottom);
            return cell && { x: cell.col, y: cell.row };
          }}
        />
      </div>
      {held.drag && heldPiece && (
        <DraggedPiece drag={held.drag} px={squarePx}>
          <FourPieceArt army={heldPiece.army} type={heldPiece.type} live={heldPiece.live} px={squarePx} />
        </DraggedPiece>
      )}
      {fx.layer}

      {corners &&
        (Object.keys(sides) as Side[]).map((side) => {
          const army = sides[side];
          const content = corners[army];
          if (!content) return null;
          return (
            <div key={side} className={cn('absolute size-[calc((100%-16px)*3/14)] p-[2%]', CORNER_CLASS[CORNER_OF_SIDE[side]])}>
              {content}
            </div>
          );
        })}

      <PromotionDialog
        choices={promotion?.choices ?? null}
        renderPiece={(piece) => promotion && <FourPieceArt army={promotion.army} type={piece} />}
        onPick={(piece) => {
          if (!promotion) return;
          setPromotion(null);
          onMove?.(`${promotion.from}${promotion.to}${piece}`);
        }}
        onCancel={() => setPromotion(null)}
      />
    </div>
  );
}
