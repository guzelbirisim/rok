import { type MoveInput, moveToUci, type Side, sideOf } from '@chessdc/rules';
import { Chess, type Move, type Square } from 'chess.js';
import { type CSSProperties, useEffect, useId, useMemo, useRef, useState } from 'react';
import { type Arrow, Chessboard, defaultPieces, type PieceDropHandlerArgs, type SquareHandlerArgs } from 'react-chessboard';
import { playSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { moveSoundBetween } from './moveSound';
import { PromotionDialog, type PromotionPiece } from './PromotionDialog';
import { premoveTargets } from './premove';
import { BOARD_THEMES, type BoardTheme } from './themes';
import type { PremoveControl } from './usePremove';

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
  /**
   * Premoves from `usePremove`: while it's the opponent's turn the player can queue one move for
   * `premove.color`. Tap the piece again, tap elsewhere, right-click or press Escape to cancel.
   */
  premove?: PremoveControl;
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
const PREMOVE_TINT = 'rgb(155 108 255 / 0.55)';
const PREMOVE_ARROW = 'rgb(155 108 255 / 0.85)';
const DROPPED_TINT = 'rgb(255 95 109 / 0.55)';

/** A square a selected piece can go to: a real move now, or a premove target. */
interface Target {
  from: string;
  to: string;
  capture: boolean;
}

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
  premove,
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
  // Premoving: it's the opponent's turn and this player has a side to queue a move for.
  const premoveSide = premove?.color ?? null;
  const premoving = !!onMove && !canMove && premoveSide !== null && premoveSide !== turn;
  const playable: Move[] = useMemo(() => {
    if (!canMove) return [];
    const all = chess.moves({ verbose: true });
    if (!legalMoves) return all;
    const allowed = new Set(legalMoves);
    return all.filter((m) => allowed.has(moveToUci(m)));
  }, [chess, canMove, legalMoves]);
  const options: Target[] = useMemo(() => {
    if (premoving && premoveSide) return premoveTargets(fen, premoveSide).map((t) => ({ ...t, capture: !!chess.get(t.to as Square) }));
    return playable.map((m) => ({ from: m.from, to: m.to, capture: m.isCapture() }));
  }, [premoving, premoveSide, fen, chess, playable]);
  const targets = useMemo(() => (selected ? options.filter((t) => t.from === selected) : []), [options, selected]);

  const canPickUp = (square: string | null) => !!square && options.some((t) => t.from === square);

  useEffect(() => {
    if (!premove?.current) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') premove.set(null);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [premove]);

  function queuePremove(from: string, to: string): false {
    setSelected(null);
    premove?.set({ from, to });
    // The piece stays where it is until the premove is played.
    return false;
  }

  function tryMove(from: string, to: string): boolean {
    if (premoving) return queuePremove(from, to);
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
    if (!targetSquare || !options.some((t) => t.from === sourceSquare && t.to === targetSquare)) return false;
    return tryMove(sourceSquare, targetSquare);
  }

  function onSquareClick({ square }: SquareHandlerArgs) {
    if (promotion) return;
    if (premove?.current && square === premove.current.from) {
      premove.set(null);
      setSelected(null);
      return;
    }
    if (selected && targets.some((t) => t.to === square)) {
      tryMove(selected, square);
      return;
    }
    const pick = canPickUp(square) && selected !== square;
    setSelected(pick ? (square as Square) : null);
    // Tapping somewhere that isn't one of your pieces cancels a queued premove.
    if (!pick && premoving) premove?.set(null);
  }

  function promote(piece: PromotionPiece) {
    if (!promotion) return;
    const { from, to } = promotion;
    setPromotion(null);
    onMove?.({ from, to, promotion: piece });
  }

  const styles = buildSquareStyles({
    chess,
    theme,
    lastMove,
    selected,
    selectedTint: premoving ? PREMOVE_TINT : theme.selected,
    targets,
    premove: premove?.current ?? null,
    dropped: premove?.dropped ?? null,
    extra: squareStyles,
  });
  const queued = premove?.current;
  const shownArrows = queued ? [...(arrows ?? []), { startSquare: queued.from, endSquare: queued.to, color: PREMOVE_ARROW }] : arrows;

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
            allowDragging: canMove || premoving,
            canDragPiece: ({ square }) => canPickUp(square),
            onPieceDrag: ({ square }) => setSelected(square as Square | null),
            onPieceDrop,
            onSquareClick,
            onSquareRightClick: () => premove?.set(null),
            squareStyles: styles,
            arrows: shownArrows,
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
  selectedTint: string;
  targets: Target[];
  premove: { from: string; to: string } | null;
  dropped: { from: string; to: string } | null;
  extra: Record<string, CSSProperties> | undefined;
}

function buildSquareStyles(input: SquareStyleInput): Record<string, CSSProperties> {
  const { chess, theme, lastMove, selected, selectedTint, targets, premove, dropped, extra } = input;
  const styles: Record<string, CSSProperties> = {};
  const tint = (square: string, color: string) => {
    styles[square] = { ...styles[square], backgroundColor: color };
  };
  if (lastMove) {
    tint(lastMove.from, theme.lastMove);
    tint(lastMove.to, theme.lastMove);
  }
  if (chess.inCheck()) {
    const [king] = chess.findPiece({ type: 'k', color: chess.turn() });
    if (king) styles[king] = { ...styles[king], ...CHECK };
  }
  if (premove) {
    tint(premove.from, PREMOVE_TINT);
    tint(premove.to, PREMOVE_TINT);
  }
  if (dropped) {
    tint(dropped.from, DROPPED_TINT);
    tint(dropped.to, DROPPED_TINT);
  }
  if (selected) {
    tint(selected, selectedTint);
    for (const t of targets) styles[t.to] = { ...styles[t.to], ...(t.capture ? CAPTURE_TARGET : TARGET) };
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
