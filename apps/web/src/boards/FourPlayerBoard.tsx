import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { FourArmy, FourPiece, FourPieceType } from '@rok/shared';
import { motion } from 'motion/react';
import { type CSSProperties, type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { defaultPieces } from 'react-chessboard';
import { ARMY_NAMES } from '@/features/modes/fourplayer/names';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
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
import { BOARD_INK, BOARD_THEMES } from './themes';
import { useChangeFx } from './useChangeFx';

/** A move queued while other armies are on turn. */
export interface FourPremove {
  from: string;
  to: string;
}

/** Everything the board needs to queue, show and cancel one premove (`useFourPremove`). */
export interface FourPremoveControl {
  /** Where each of the player's pieces could be premoved; empty while it's their turn or premoves are off. */
  targets: readonly FourPremove[];
  current: FourPremove | null;
  /** A premove that was just dropped because it wasn't legal any more; shown as a short red flash. */
  dropped: FourPremove | null;
  set(premove: FourPremove | null): void;
}

export interface FourPlayerBoardProps {
  pieces: readonly FourPiece[];
  /** The army drawn at the bottom (the viewer's). */
  bottom?: FourArmy;
  /** UCI moves the viewer may play now; pieces with none can't be picked up. */
  legalMoves?: readonly string[];
  onMove?: (uci: string) => void;
  /**
   * Premoves: while others are on turn the player can queue one move (purple squares and arrow). Tap the piece
   * again, tap elsewhere, right-click or press Escape to cancel.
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
// The same marks as the 8x8 board: premoves in purple, a dropped one in red, the end glows of BoardEndMarks.
const PREMOVE_TINT = 'rgb(155 108 255 / 0.55)';
const PREMOVE_ARROW = 'rgb(155 108 255 / 0.85)';
const DROPPED_TINT = 'rgb(255 95 109 / 0.55)';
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
 * One piece filled with its army color, or grey once the army is out. Uses Chessnut's shapes when a Chessnut set
 * (Chessnut, Gold, Glow: armies keep their own colors) is picked in Settings, unless `px` (the drawn size) is under
 * 30px: then react-chessboard's classic (MIT) art, which reads better small.
 */
export function FourPieceArt({ army, type, live = true, px }: { army: FourArmy; type: FourPieceType; live?: boolean; px?: number }) {
  const set = useSettings((s) => s.pieceSet);
  const fill = live ? ARMY_COLORS[army] : DEAD_COLOR;
  if (set !== 'classic' && !(px !== undefined && px > 0 && px < MIN_CHESSNUT_SQUARE))
    return <img src={chessnutDataUrl(type, fill)} alt="" draggable={false} className="block size-full" />;
  return defaultPieces[`w${type.toUpperCase()}`]?.({ fill, svgStyle: { display: 'block' } });
}

const PROMOTION_ORDER: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

interface PendingPromotion {
  from: string;
  to: string;
  army: FourArmy;
  choices: PromotionPiece[];
}

/**
 * The 160-square 4 Player Chess board: a 14x14 grid with cut corners, turned so `bottom` sits at the
 * bottom. Tap a piece, then a dot. Grey pieces belong to armies that are out.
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

  // A new position clears any half-made move.
  const [shownMoves, setShownMoves] = useState(legalMoves);
  if (shownMoves !== legalMoves) {
    setShownMoves(legalMoves);
    setSelected(null);
    setPromotion(null);
  }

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
  const bySquare = useMemo(() => new Map(pieces.map((p) => [p.square, p])), [pieces]);
  const moves = useMemo(
    () =>
      premoving && premoveTargets
        ? premoveTargets.map((t) => ({ ...t, promotion: null }))
        : legalMoves.flatMap((uci) => parseUci(uci) ?? []),
    [premoving, premoveTargets, legalMoves],
  );
  const targets = useMemo(() => new Set(selected ? moves.filter((m) => m.from === selected).map((m) => m.to) : []), [moves, selected]);
  const kingsInCheck = useMemo(
    () => new Set(pieces.filter((p) => p.type === 'k' && p.live && checked.includes(p.army)).map((p) => p.square)),
    [pieces, checked],
  );
  const glows = useMemo(() => new Map(endMarks?.map((m) => [m.square, m.tone])), [endMarks]);
  const cells = useMemo(() => SQUARE_NAMES.map((square) => ({ square, cell: displayCell(square, bottom)! })), [bottom]);
  const sides = sidesFor(bottom);
  const lastFrom = lastMove ? displayCell(lastMove.from, bottom) : null;
  const lastTo = lastMove ? displayCell(lastMove.to, bottom) : null;
  const queued = premove?.current ?? null;
  const dropped = premove?.dropped ?? null;

  useEffect(() => {
    if (!queued || !premove) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') premove.set(null);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [queued, premove]);

  function tap(square: string) {
    if (promotion || !onMove) return;
    if (queued && square === queued.from) {
      premove?.set(null);
      setSelected(null);
      return;
    }
    if (selected && targets.has(square)) {
      setSelected(null);
      if (premoving) {
        // The piece stays where it is until the premove is played; a promotion becomes a queen.
        premove?.set({ from: selected, to: square });
        return;
      }
      const options = moves.filter((m) => m.from === selected && m.to === square);
      const army = bySquare.get(selected)?.army;
      if (options.length > 1 && army) {
        const choices = PROMOTION_ORDER.filter((p) => options.some((m) => m.promotion === p));
        setPromotion({ from: selected, to: square, army, choices });
        return;
      }
      onMove(`${selected}${square}${options[0]?.promotion ?? ''}`);
      return;
    }
    const pick = square !== selected && moves.some((m) => m.from === square);
    setSelected(pick ? square : null);
    // Tapping somewhere that isn't one of your pieces cancels a queued premove.
    if (!pick && premoving) premove?.set(null);
  }

  function squareTint(square: string): string | null {
    if (square === selected) return premoving ? PREMOVE_TINT : theme.selected;
    if (queued && (square === queued.from || square === queued.to)) return PREMOVE_TINT;
    if (dropped && (square === dropped.from || square === dropped.to)) return DROPPED_TINT;
    if (square === lastMove?.from || square === lastMove?.to) return theme.lastMove;
    return null;
  }

  /** Right-click cancels a queued premove (or a half-made one), like on the 8x8 board. */
  function cancelPremove(e: MouseEvent) {
    if (!queued && !(premoving && selected)) return;
    e.preventDefault();
    premove?.set(null);
    setSelected(null);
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
      <div ref={gridRef} className="grid size-full grid-cols-14 grid-rows-14">
        {cells.map(({ square, cell }) => {
          const piece = bySquare.get(square);
          const tint = squareTint(square);
          const glow = glows.get(square);
          const style: CSSProperties = {
            gridRow: cell.row + 1,
            gridColumn: cell.col + 1,
            backgroundColor: isDark(square) ? theme.dark : theme.light,
            // Selection, premove and last move are overlays on the square color, over the tile's bottom shade.
            boxShadow: [tint ? `inset 0 0 0 999px ${tint}` : null, `inset 0 -2px 0 ${isDark(square) ? theme.darkShade : theme.lightShade}`]
              .filter(Boolean)
              .join(', '),
          };
          const target = targets.has(square);
          const slide = animate && piece && square === lastMove?.to && lastFrom && lastTo;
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
              onClick={() => tap(square)}
              onContextMenu={cancelPremove}
            >
              {kingsInCheck.has(square) && !glow && <span className="absolute inset-0 animate-pulse" style={CHECK} />}
              {glow && <span className="absolute inset-0 rounded-[4px]" style={END_GLOW[glow]} />}
              {piece && (
                <motion.div
                  key={slide ? `${lastMove?.from}-${square}` : square}
                  className={cn('relative size-full', !piece.live && 'opacity-70', fx.arriving.has(square) && 'opacity-0')}
                  initial={slide ? { x: `${(lastFrom.col - lastTo.col) * 100}%`, y: `${(lastFrom.row - lastTo.row) * 100}%` } : false}
                  animate={{ x: 0, y: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  style={{ zIndex: slide ? 2 : 1 }}
                >
                  <FourPieceArt army={piece.army} type={piece.type} live={piece.live} px={squarePx} />
                </motion.div>
              )}
              {target && (
                <span
                  className={cn(
                    'pointer-events-none absolute inset-0 z-10 m-auto rounded-full',
                    piece ? 'size-full ring-[3px] ring-inset' : 'size-[30%]',
                  )}
                  style={piece ? ({ '--tw-ring-color': theme.moveDot } as CSSProperties) : { backgroundColor: theme.moveDot }}
                />
              )}
            </button>
          );
        })}
      </div>

      {queued && <PremoveArrow premove={queued} bottom={bottom} />}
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

/** The queued premove as a purple arrow over the squares; it never takes pointer events. */
function PremoveArrow({ premove, bottom }: { premove: FourPremove; bottom: FourArmy }) {
  const from = displayCell(premove.from, bottom);
  const to = displayCell(premove.to, bottom);
  if (!from || !to) return null;
  const [x1, y1, x2, y2] = [from.col + 0.5, from.row + 0.5, to.col + 0.5, to.row + 0.5];
  const length = Math.hypot(x2 - x1, y2 - y1);
  // Stop short of the target's center so the head sits on the square, not past it.
  const end = Math.max(0, (length - 0.3) / length);
  return (
    <svg aria-hidden viewBox="0 0 14 14" className="pointer-events-none absolute inset-2 z-20 size-[calc(100%-16px)]">
      <defs>
        <marker id="four-premove-head" viewBox="0 0 4 4" refX="2" refY="2" markerWidth="2.4" markerHeight="2.4" orient="auto">
          <path d="M0,0 L4,2 L0,4 z" fill={PREMOVE_ARROW} />
        </marker>
      </defs>
      <line
        x1={x1}
        y1={y1}
        x2={x1 + (x2 - x1) * end}
        y2={y1 + (y2 - y1) * end}
        stroke={PREMOVE_ARROW}
        strokeWidth={0.22}
        strokeLinecap="round"
        markerEnd="url(#four-premove-head)"
      />
    </svg>
  );
}
