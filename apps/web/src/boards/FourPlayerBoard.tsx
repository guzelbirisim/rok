import type { FourArmy, FourPiece, FourPieceType } from '@rok/shared';
import { motion } from 'motion/react';
import { type CSSProperties, type ReactNode, useMemo, useState } from 'react';
import { defaultPieces } from 'react-chessboard';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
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

export interface FourPlayerBoardProps {
  pieces: readonly FourPiece[];
  /** The army drawn at the bottom (the viewer's). */
  bottom?: FourArmy;
  /** UCI moves the viewer may play now; pieces with none can't be picked up. */
  legalMoves?: readonly string[];
  onMove?: (uci: string) => void;
  lastMove?: { from: string; to: string } | null;
  /** Armies whose king glows red. */
  checked?: readonly FourArmy[];
  /** Content for each army's cut-away corner (scores, status). */
  corners?: Partial<Record<FourArmy, ReactNode>>;
  /** Vertical pixels used by everything else on screen; the board fills the rest. Unset: inherit `--board-reserve`. */
  reserve?: number;
  className?: string;
}

/** Shared empties: a new array each render would look like a new position and clear the selection forever. */
export const NO_MOVES: readonly string[] = [];
const NO_ARMIES: readonly FourArmy[] = [];
const CHECK: CSSProperties = {
  background: 'radial-gradient(circle, rgb(255 70 90 / 0.95) 0%, rgb(255 70 90 / 0.55) 40%, transparent 72%)',
};
const CORNER_CLASS: Record<Corner, string> = {
  'top-left': 'top-2 left-2',
  'top-right': 'top-2 right-2',
  'bottom-left': 'bottom-2 left-2',
  'bottom-right': 'bottom-2 right-2',
};
const PIECE_NAMES: Record<FourPieceType, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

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
 * One piece filled with its army color, or grey once the army is out. Uses the Chessnut set when it is picked in
 * Settings, unless `px` (the drawn size) is under 30px: then react-chessboard's classic (MIT) art, which reads better small.
 */
export function FourPieceArt({ army, type, live = true, px }: { army: FourArmy; type: FourPieceType; live?: boolean; px?: number }) {
  const set = useSettings((s) => s.pieceSet);
  const fill = live ? ARMY_COLORS[army] : DEAD_COLOR;
  if (set === 'chessnut' && !(px !== undefined && px > 0 && px < MIN_CHESSNUT_SQUARE))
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
  lastMove,
  checked = NO_ARMIES,
  corners,
  reserve,
  className,
}: FourPlayerBoardProps) {
  const theme = BOARD_THEMES[useSettings((s) => s.boardTheme)];
  const animate = useSettings((s) => s.pieceAnimation);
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

  const bySquare = useMemo(() => new Map(pieces.map((p) => [p.square, p])), [pieces]);
  const moves = useMemo(() => legalMoves.flatMap((uci) => parseUci(uci) ?? []), [legalMoves]);
  const targets = useMemo(() => new Set(selected ? moves.filter((m) => m.from === selected).map((m) => m.to) : []), [moves, selected]);
  const kingsInCheck = useMemo(
    () => new Set(pieces.filter((p) => p.type === 'k' && p.live && checked.includes(p.army)).map((p) => p.square)),
    [pieces, checked],
  );
  const cells = useMemo(() => SQUARE_NAMES.map((square) => ({ square, cell: displayCell(square, bottom)! })), [bottom]);
  const sides = sidesFor(bottom);
  const lastFrom = lastMove ? displayCell(lastMove.from, bottom) : null;
  const lastTo = lastMove ? displayCell(lastMove.to, bottom) : null;

  function tap(square: string) {
    if (promotion || !onMove) return;
    if (selected && targets.has(square)) {
      const options = moves.filter((m) => m.from === selected && m.to === square);
      const army = bySquare.get(selected)?.army;
      setSelected(null);
      if (options.length > 1 && army) {
        const choices = PROMOTION_ORDER.filter((p) => options.some((m) => m.promotion === p));
        setPromotion({ from: selected, to: square, army, choices });
        return;
      }
      onMove(`${selected}${square}${options[0]?.promotion ?? ''}`);
      return;
    }
    setSelected(square !== selected && moves.some((m) => m.from === square) ? square : null);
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
      className={cn('board-fit relative mx-auto aspect-square touch-none select-none rounded-[22px] p-2 outline-none', className)}
    >
      <div ref={gridRef} className="grid size-full grid-cols-14 grid-rows-14">
        {cells.map(({ square, cell }) => {
          const piece = bySquare.get(square);
          const isLast = square === lastMove?.from || square === lastMove?.to;
          const style: CSSProperties = {
            gridRow: cell.row + 1,
            gridColumn: cell.col + 1,
            backgroundColor: isDark(square) ? theme.dark : theme.light,
            // Selection and last move are overlays on the square color, over the tile's bottom shade.
            boxShadow: [
              square === selected ? `inset 0 0 0 999px ${theme.selected}` : isLast ? `inset 0 0 0 999px ${theme.lastMove}` : null,
              `inset 0 -2px 0 ${isDark(square) ? theme.darkShade : theme.lightShade}`,
            ]
              .filter(Boolean)
              .join(', '),
          };
          const target = targets.has(square);
          const slide = animate && piece && square === lastMove?.to && lastFrom && lastTo;
          return (
            <button
              key={square}
              type="button"
              tabIndex={onMove ? 0 : -1}
              aria-label={piece ? `${piece.army} ${PIECE_NAMES[piece.type]} on ${square}` : square}
              style={style}
              className={cn(
                'relative outline-none focus-visible:z-20 focus-visible:ring-4 focus-visible:ring-ring',
                !onMove && 'cursor-default',
              )}
              onClick={() => tap(square)}
            >
              {kingsInCheck.has(square) && <span className="absolute inset-0 animate-pulse" style={CHECK} />}
              {piece && (
                <motion.div
                  key={slide ? `${lastMove?.from}-${square}` : square}
                  className={cn('relative size-full', !piece.live && 'opacity-70')}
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
