import { type MoveInput, moveToUci, type Side, sideOf } from '@chessdc/rules';
import { Chess, type Move, type Square } from 'chess.js';
import { type CSSProperties, useEffect, useId, useMemo, useRef, useState } from 'react';
import { type Arrow, Chessboard, defaultPieces, type PieceDropHandlerArgs, type SquareHandlerArgs } from 'react-chessboard';
import { playSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { moveSoundBetween } from './moveSound';
import { PromotionDialog, type PromotionPiece } from './PromotionDialog';
import { BOARD_THEMES, type BoardTheme } from './themes';

export type { Arrow };

export interface Board8Props {
  fen: string;
  orientation?: Side;
  /** Which side the user may move right now; null = view only. */
  movable?: Side | 'both' | null;
  /**
   * Called with a legal move. Return false to reject it (the piece snaps back).
   * Promotions arrive with `promotion` already picked.
   */
  onMove?: (move: MoveInput) => boolean;
  lastMove?: { from: string; to: string } | null;
  arrows?: Arrow[];
  /** Extra per-square styles, merged over the built-in highlights. */
  squareStyles?: Record<string, CSSProperties>;
  /** Skip the promotion picker and always promote to a queen. */
  autoQueen?: boolean;
  /**
   * Further limits play to these UCI moves (e.g. ["e2e4", "e7e8q"]), on top of chess rules:
   * only their pieces can be picked up, only their targets get dots, only their promotions are offered.
   */
  legalMoves?: readonly string[];
  /** Play move/capture/check sounds when the position advances by one move. */
  sounds?: boolean;
  /**
   * Vertical pixels used by everything else on screen (header, player rows, buttons).
   * The board grows to fill the rest of the viewport height and never makes the page scroll.
   */
  reserve?: number;
  className?: string;
}

const CHECK: CSSProperties = {
  background: 'radial-gradient(circle, rgb(255 70 90 / 0.95) 0%, rgb(255 70 90 / 0.55) 40%, transparent 72%)',
};
const TARGET: CSSProperties = { background: 'radial-gradient(circle, rgb(20 26 46 / 0.32) 24%, transparent 26%)' };
const CAPTURE_TARGET: CSSProperties = { background: 'radial-gradient(circle, transparent 60%, rgb(20 26 46 / 0.32) 62%)' };
const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'n', 'r', 'b'];

interface PendingPromotion {
  from: string;
  to: string;
  side: Side;
  pieces: PromotionPiece[];
}

/**
 * The standard 8x8 board: drag or tap to move, legal-move dots, last-move and check highlights,
 * arrows, a promotion picker and themed squares. Rules come from chess.js.
 */
export function Board8({
  fen,
  orientation = 'white',
  movable = null,
  onMove,
  lastMove,
  arrows,
  squareStyles,
  autoQueen,
  legalMoves,
  sounds = true,
  reserve = 190,
  className,
}: Board8Props) {
  const id = useId();
  const theme = BOARD_THEMES[useSettings((s) => s.boardTheme)];
  const animate = useSettings((s) => s.pieceAnimation);
  const chess = useMemo(() => new Chess(fen), [fen]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<PendingPromotion | null>(null);

  useMoveSounds(fen, lastMove ?? null, sounds);

  // A new position (opponent moved, or ours was accepted) clears any half-made move.
  const [shownFen, setShownFen] = useState(fen);
  if (shownFen !== fen) {
    setShownFen(fen);
    setSelected(null);
    setPromotion(null);
  }

  const turn = sideOf(chess.turn());
  const canMove = !!onMove && (movable === 'both' || movable === turn);
  const playable: Move[] = useMemo(() => {
    if (!canMove) return [];
    const all = chess.moves({ verbose: true });
    if (!legalMoves) return all;
    const allowed = new Set(legalMoves);
    return all.filter((m) => allowed.has(moveToUci(m)));
  }, [chess, canMove, legalMoves]);
  const targets = useMemo(() => (selected ? playable.filter((m) => m.from === selected) : []), [playable, selected]);

  const canPickUp = (square: string | null) => !!square && playable.some((m) => m.from === square);

  function tryMove(from: string, to: string): boolean {
    const candidates = playable.filter((m) => m.from === from && m.to === to);
    const first = candidates[0];
    if (!first || !onMove) return false;
    setSelected(null);
    if (!first.isPromotion()) return onMove({ from, to });
    const pieces = PROMOTION_PIECES.filter((p) => candidates.some((m) => m.promotion === p));
    if (autoQueen && pieces.includes('q')) return onMove({ from, to, promotion: 'q' });
    if (pieces.length === 1) return onMove({ from, to, promotion: pieces[0] });
    setPromotion({ from, to, side: turn, pieces });
    return false;
  }

  function onPieceDrop({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean {
    if (!targetSquare || !canMove) return false;
    return tryMove(sourceSquare, targetSquare);
  }

  function onSquareClick({ square }: SquareHandlerArgs) {
    if (promotion) return;
    if (selected && targets.some((m) => m.to === square)) {
      tryMove(selected, square);
      return;
    }
    setSelected(canPickUp(square) && selected !== square ? (square as Square) : null);
  }

  function promote(piece: PromotionPiece) {
    if (!promotion) return;
    const { from, to } = promotion;
    setPromotion(null);
    onMove?.({ from, to, promotion: piece });
  }

  const styles = buildSquareStyles({ chess, theme, lastMove, selected, targets, extra: squareStyles });

  return (
    <div
      style={{ '--board-reserve': `${reserve}px` } as CSSProperties}
      // Where the promotion dialog returns focus when nothing else had it.
      tabIndex={-1}
      className={cn(
        'board-fit relative mx-auto aspect-square touch-none select-none rounded-2xl bg-[color-mix(in_oklab,var(--card)_70%,black)] p-1.5 shadow-[0_6px_0_rgb(0_0_0/0.35),0_18px_40px_-16px_rgb(0_0_0/0.7)] outline-none',
        className,
      )}
    >
      <div className="overflow-hidden rounded-xl">
        <Chessboard
          options={{
            id,
            position: fen,
            boardOrientation: orientation,
            allowDragging: canMove,
            canDragPiece: ({ square }) => canPickUp(square),
            onPieceDrag: ({ square }) => setSelected(square as Square | null),
            onPieceDrop,
            onSquareClick,
            squareStyles: styles,
            arrows,
            darkSquareStyle: { backgroundColor: theme.dark },
            lightSquareStyle: { backgroundColor: theme.light },
            darkSquareNotationStyle: { color: theme.light },
            lightSquareNotationStyle: { color: theme.dark },
            alphaNotationStyle: NOTATION,
            numericNotationStyle: NOTATION,
            dropSquareStyle: { boxShadow: 'inset 0 0 0 4px rgb(255 255 255 / 0.75)' },
            showAnimations: animate,
            animationDurationInMs: 200,
          }}
        />
      </div>
      <PromotionDialog
        choices={promotion?.pieces ?? null}
        renderPiece={(p) => defaultPieces[`${promotion?.side === 'black' ? 'b' : 'w'}${p.toUpperCase()}`]?.()}
        onPick={promote}
        onCancel={() => setPromotion(null)}
      />
    </div>
  );
}

const NOTATION: CSSProperties = { fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: '11px' };

interface SquareStyleInput {
  chess: Chess;
  theme: BoardTheme;
  lastMove: { from: string; to: string } | null | undefined;
  selected: Square | null;
  targets: Move[];
  extra: Record<string, CSSProperties> | undefined;
}

function buildSquareStyles({ chess, theme, lastMove, selected, targets, extra }: SquareStyleInput): Record<string, CSSProperties> {
  const styles: Record<string, CSSProperties> = {};
  if (lastMove) {
    styles[lastMove.from] = { backgroundColor: theme.lastMove };
    styles[lastMove.to] = { backgroundColor: theme.lastMove };
  }
  if (chess.inCheck()) {
    const [king] = chess.findPiece({ type: 'k', color: chess.turn() });
    if (king) styles[king] = { ...styles[king], ...CHECK };
  }
  if (selected) {
    styles[selected] = { ...styles[selected], backgroundColor: theme.selected };
    for (const m of targets) styles[m.to] = { ...styles[m.to], ...(m.isCapture() ? CAPTURE_TARGET : TARGET) };
  }
  if (extra) for (const [sq, s] of Object.entries(extra)) styles[sq] = { ...styles[sq], ...s };
  return styles;
}

/** Plays a sound whenever `fen` advances by exactly the move in `lastMove`. */
function useMoveSounds(fen: string, lastMove: { from: string; to: string } | null, enabled: boolean): void {
  const previous = useRef(fen);
  useEffect(() => {
    const before = previous.current;
    previous.current = fen;
    if (!enabled || !lastMove || before === fen) return;
    const sound = moveSoundBetween(before, fen, lastMove);
    if (sound) playSound(sound);
  }, [fen, lastMove, enabled]);
}
