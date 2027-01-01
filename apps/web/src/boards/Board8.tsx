import { type MoveInput, moveToUci, type Side, sideOf } from '@rok/rules';
import { Chess, type Move, type Square } from 'chess.js';
import {
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type Arrow, Chessboard, type PieceDropHandlerArgs, type SquareHandlerArgs } from 'react-chessboard';
import { playSound } from '@/lib/sound';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { ArrowLayer } from './ArrowLayer';
import { captureHint, DROPPED_TINT, HOVER_FRAME, moveHint, PREMOVE_TINT } from './boardDrawing';
import { promotionStart } from './boardFx';
import { allSquares, type BoardMarks, boxEdges, squareAtXY, squareXY } from './boardMarks';
import { type PlayedMove, playedBetween } from './moveSound';
import { PromotionDialog, type PromotionPiece } from './PromotionDialog';
import { ARRIVAL_MS, type PieceFlight, useFlights, usePieceMotion } from './pieceFlight';
import { type PieceKey, usePieces } from './pieces';
import { type Premove, premovedFen, premoveTargets } from './premove';
import { BOARD_INK, BOARD_THEMES, type BoardTheme, squareLook } from './themes';
import { useBoardDrawing } from './useBoardDrawing';
import { type BoardFx, useBoardFx } from './useBoardFx';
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
  arrows?: readonly Arrow[];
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
   * Premoves from `usePremove`: while it's the opponent's turn the player can queue moves for `premove.color`, each
   * shown as if played. Right-click or Escape cancels them all; so does tapping anywhere that isn't a move by touch.
   */
  premove?: PremoveControl;
  /** Play move/capture/check sounds when the position advances by one move. */
  sounds?: boolean;
  /**
   * Vertical pixels used by everything else on screen (header, player rows, buttons).
   * The board grows to fill the rest of the viewport height and never makes the page scroll.
   */
  reserve?: number;
  /** Drawn over the 64 squares (not the bezel), e.g. drop targets. */
  overlay?: ReactNode;
  /** Called with every tapped or clicked square, for "tap a square" answers. Moving still works as usual. */
  onSquareTap?: (square: string) => void;
  /** Teaching marks: ringed squares, good and bad tints and a box outline, drawn over the squares. */
  marks?: BoardMarks;
  /** Writes each square's name on it (the visualization board, where pieces are hidden). */
  coordinatesOnSquares?: boolean;
  /**
   * Pieces flying to or from a capture tray (`useCaptureTrays`). Pass them only for a move that just
   * arrived live; each id plays once, and nothing flies with reduced motion or piece animation off.
   */
  flights?: readonly PieceFlight[];
  className?: string;
}

// backgroundImage, not the background shorthand: squares already set backgroundColor, and mixing the
// two in one style object makes React warn and can drop the square color on rerender.
const CHECK: CSSProperties = {
  backgroundImage: 'radial-gradient(circle, rgb(255 70 90 / 0.95) 0%, rgb(255 70 90 / 0.55) 40%, transparent 72%)',
};
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'n', 'r', 'b'];
const NO_PREMOVES: readonly Premove[] = [];
const NO_ARROWS: readonly Arrow[] = [];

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
  pieces: readonly PromotionPiece[];
  /** Picked while it was the opponent's turn. It stays open when they move, and plays right away if the turn has come. */
  premove?: boolean;
}

/**
 * The standard 8x8 board: drag or tap to move, legal-move dots, last-move and check highlights,
 * arrows, a promotion picker and themed squares. Rules come from chess.js. Players can draw on it with the right
 * mouse button (`useBoardDrawing`).
 */
export function Board8({
  fen,
  orientation = 'white',
  movable = null,
  onMove,
  lastMove,
  arrows = NO_ARROWS,
  squareStyles,
  autoQueen,
  legalMoves,
  premove,
  sounds = true,
  reserve = 190,
  overlay,
  onSquareTap,
  marks,
  coordinatesOnSquares,
  flights,
  className,
}: Board8Props) {
  const id = useId();
  const theme = BOARD_THEMES[useSettings((s) => s.boardTheme)];
  const animate = useSettings((s) => s.pieceAnimation);
  const fx = useBoardFx();
  const motion = usePieceMotion();
  const bezelRef = useRef<HTMLDivElement>(null);
  const [frameRef, frameBox] = useElementSize<HTMLDivElement>();
  // Without validation a board can show any position, including an empty one (pieces hidden) or a lone piece.
  const chess = useMemo(() => new Chess(fen, { skipValidation: true }), [fen]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<PendingPromotion | null>(null);
  const dragging = useRef(false);
  /** The press under way was already acted on, so the click that ends it only has to let go. */
  const pressed = useRef(false);
  /** The pressed square, when its piece was already picked up: letting go there puts it down. */
  const pressedAgain = useRef<string | null>(null);
  /** Where the press under way played a move. Its mousedown or touchstart is still to come and mustn't drag the piece that landed there. */
  const [landed, setLanded] = useState<string | null>(null);

  // Queued premoves are drawn as if they had been played, and the next one is picked from there. That holds right
  // after the opponent moved too, so the piece of a premove being played doesn't jump back first.
  const premoveSide = premove?.color ?? null;
  const queue = premove?.queue ?? NO_PREMOVES;
  const drawnFen = useMemo(() => (premoveSide ? premovedFen(fen, premoveSide, queue) : fen), [fen, premoveSide, queue]);
  const drawn = useMemo(() => (drawnFen === fen ? chess : new Chess(drawnFen, { skipValidation: true })), [drawnFen, fen, chess]);

  // A new position (opponent moved, or ours was accepted) clears any half-made move, except a piece picked up
  // while the opponent was thinking: it stays picked while it's still there. When the position is exactly
  // `lastMove` played (live, or one step forward in a replay), that move gets its sound and effects.
  const [shown, setShown] = useState<Shown>({ fen, played: null, nonce: 0 });
  if (shown.fen !== fen) {
    setShown({ fen, played: lastMove ? playedBetween(shown.fen, fen, lastMove) : null, nonce: shown.nonce + 1 });
    if (selected && (!premoveSide || drawn.get(selected)?.color !== premoveSide[0])) setSelected(null);
    if (!promotion?.premove) setPromotion(null);
  }
  const squareEl = (square: string) => document.getElementById(`${id}-square-${square}`);

  // A promoted piece that isn't coming back off a capture rail arcs in from beside the board.
  const promoted = shown.played?.promotion ?? null;
  const allFlights = useMemo(() => {
    if (!promoted || !motion || flights?.some((f) => f.direction === 'in' && f.square === promoted.square)) return flights;
    const color = promoted.piece.side === 'white' ? 'w' : 'b';
    const arrival: PieceFlight = {
      id: `promotion-${shown.nonce}`,
      piece: `${color}${promoted.piece.type.toUpperCase()}` as PieceKey,
      direction: 'in',
      square: promoted.square,
      target: () => {
        const square = document.getElementById(`${id}-square-${promoted.square}`);
        const board = bezelRef.current;
        return square && board ? promotionStart(square.getBoundingClientRect(), board.getBoundingClientRect()) : null;
      },
      replaces: { piece: `${color}P`, from: promoted.from },
      ms: ARRIVAL_MS,
      twirl: true,
    };
    return [...(flights ?? []), arrival];
  }, [flights, promoted, motion, shown.nonce, id]);

  const flying = useFlights(allFlights, id, usePieces(), (flight) => {
    // A soft clack as a taken piece lands on its rail; a twinkle as a promoted piece lands on its square.
    if (flight.direction === 'in') fx.promoted(squareEl(flight.square), sounds);
    else if (sounds) playSound('clack');
  });
  const pieces = flying.pieces;

  usePlayedFx(shown, { fx, sounds, motion, squareEl, shake: bezelRef });

  const turn = sideOf(chess.turn());
  const canMove = !!onMove && (movable === 'both' || movable === turn);
  // Premoving: it's the opponent's turn and this player has a side to queue a move for.
  const premoving = !!onMove && !canMove && premoveSide !== null && premoveSide !== turn;
  const playable: Move[] = useMemo(() => {
    if (!canMove) return [];
    const all = chess.moves({ verbose: true });
    if (!legalMoves) return all;
    const allowed = new Set(legalMoves);
    return all.filter((m) => allowed.has(moveToUci(m)));
  }, [chess, canMove, legalMoves]);
  const options: Target[] = useMemo(() => {
    if (premoving && premoveSide) return premoveTargets(drawnFen, premoveSide).map((t) => ({ ...t, capture: !!drawn.get(t.to as Square) }));
    return playable.map((m) => ({ from: m.from, to: m.to, capture: m.isCapture() }));
  }, [premoving, premoveSide, drawnFen, drawn, playable]);
  const targets = useMemo(() => (selected ? options.filter((t) => t.from === selected) : []), [options, selected]);

  const canPickUp = (square: string | null) => !!square && options.some((t) => t.from === square);

  useEffect(() => {
    if (!premove?.queue.length) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') premove.clear();
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [premove]);

  const drawing = useBoardDrawing({
    columns: 8,
    rows: 8,
    squareAt: (x, y) => squareAtXY(x, y, orientation),
    position: fen,
    onRightPress: () => {
      // The board library puts a dragged piece back by itself.
      if (dragging.current) return true;
      setSelected(null);
      if (queue.length === 0) return false;
      premove?.clear();
      return true;
    },
  });

  function addPremove(move: Premove): boolean {
    const added = !!premove?.add(move);
    if (added && sounds) playSound('clack');
    return added;
  }

  function queuePremove(from: string, to: string): boolean {
    setSelected(null);
    const piece = drawn.get(from as Square)?.type;
    if (piece === 'p' && (to[1] === '1' || to[1] === '8') && !autoQueen && premoveSide) {
      setPromotion({ from, to, side: premoveSide, pieces: PROMOTION_PIECES, premove: true });
      return false;
    }
    const castles = piece === 'k' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2;
    // react-chessboard finishes a dropped castle on a timer that a position arriving meanwhile doesn't stop, so
    // that drop isn't claimed as made: king and rook then slide like in any other new position.
    return addPremove({ from, to }) && !castles;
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

  /** Pressing a square acts at once: it plays the picked up piece there, or picks up the piece on it. True if it played. */
  function press(square: string): boolean {
    pressedAgain.current = null;
    if (promotion) return false;
    if (selected && targets.some((t) => t.to === square)) {
      tryMove(selected, square);
      return true;
    }
    if (canPickUp(square)) {
      if (selected === square) pressedAgain.current = square;
      setSelected(square as Square);
      return false;
    }
    setSelected(null);
    if (drawing.byTouch()) premove?.clear();
    return false;
  }

  /** Letting go of a square without having dragged its piece anywhere. */
  function release(square: string) {
    pressed.current = false;
    setLanded(null);
    if (pressedAgain.current !== square) return;
    pressedAgain.current = null;
    setSelected(null);
    // Without a right button, tapping a premoved piece twice cancels too.
    if (drawing.byTouch() && queue.some((m) => m.to === square)) premove?.clear();
  }

  function onPointerDownCapture(e: PointerEvent<HTMLDivElement>) {
    // A second finger on the board mustn't play the piece the first one is holding.
    if (dragging.current && !e.isPrimary) return;
    drawing.handlers.onPointerDownCapture(e);
    const square = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-square]')?.dataset.square : undefined;
    // Layers over the squares (pocket drops) take their own presses.
    if (e.button !== 0 || !square || !squareEl(square)?.contains(e.target as Element)) return;
    pressed.current = true;
    const played = press(square);
    setLanded(played ? square : null);
    // A press that played a move mustn't also pick up the piece it lands on.
    if (played) e.stopPropagation();
  }

  function onMouseDownCapture(e: MouseEvent<HTMLDivElement>) {
    drawing.handlers.onMouseDownCapture(e);
    // The press may have opened the promotion picker, and the mousedown after it would take the focus back to the board.
    if (landed && e.button === 0) e.preventDefault();
  }

  function onPieceDrop({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean {
    dragging.current = false;
    if (targetSquare === sourceSquare) {
      onSquareTap?.(sourceSquare);
      release(sourceSquare);
      return false;
    }
    pressed.current = false;
    // Dropped where it can't go, the piece goes back and stays picked up.
    if (!targetSquare || !options.some((t) => t.from === sourceSquare && t.to === targetSquare)) return false;
    return tryMove(sourceSquare, targetSquare);
  }

  /** A press on a square without a piece to drag ends here, and so does a click that had no press (assistive tech). */
  function onSquareClick({ square }: SquareHandlerArgs) {
    if (!square) return;
    onSquareTap?.(square);
    if (!pressed.current) press(square);
    release(square);
  }

  function promote(piece: PromotionPiece) {
    if (!promotion) return;
    const { from, to } = promotion;
    setPromotion(null);
    if (premoving) addPremove({ from, to, promotion: piece });
    else if (playable.some((m) => m.from === from && m.to === to && m.promotion === piece)) onMove?.({ from, to, promotion: piece });
  }

  const styles = buildSquareStyles({
    chess,
    theme,
    lastMove,
    selected,
    targets,
    queue,
    dropped: premove?.dropped ?? null,
    highlights: drawing.highlights,
    extra: squareStyles,
  });

  const files = orientation === 'white' ? FILES : [...FILES].reverse();
  const ranks = orientation === 'white' ? RANKS : [...RANKS].reverse();

  return (
    <div
      style={
        {
          '--board-reserve': `${reserve}px`,
          paddingBottom: 'calc(var(--bz-edge) + var(--bz-border))',
          ...bezelVars(frameBox.width),
        } as CSSProperties
      }
      // Where the promotion dialog returns focus when nothing else had it.
      ref={frameRef}
      tabIndex={-1}
      className={cn('board-fit relative mx-auto aspect-square touch-none select-none outline-none', className)}
    >
      {/* The bezel: frame color, ink border, solid bottom edge, coordinates in the gutters. */}
      <div
        ref={bezelRef}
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
        <div
          className="relative overflow-hidden"
          style={{ borderRadius: 'var(--bz-inner-radius)', boxShadow: theme.glow }}
          {...drawing.handlers}
          onPointerDownCapture={onPointerDownCapture}
          onMouseDownCapture={onMouseDownCapture}
        >
          <Chessboard
            options={{
              id,
              // Only the pieces: a premove being played changes turn and counters but moves nothing on the board.
              position: drawnFen.split(' ')[0],
              boardOrientation: orientation,
              pieces,
              allowDragging: canMove || premoving,
              canDragPiece: ({ square }) => square !== landed && canPickUp(square),
              onPieceDrag: ({ square }) => {
                dragging.current = true;
                setSelected(square as Square | null);
              },
              onPieceDragCancel: () => {
                dragging.current = false;
                pressed.current = false;
                setSelected(null);
              },
              onPieceDrop,
              onSquareClick,
              squareStyles: styles,
              allowDrawingArrows: false,
              darkSquareStyle: { ...squareLook(theme, true), boxShadow: `inset 0 -3px 0 ${theme.darkShade}` },
              lightSquareStyle: { ...squareLook(theme, false), boxShadow: `inset 0 -3px 0 ${theme.lightShade}` },
              showNotation: false,
              dropSquareStyle: { boxShadow: `inset 0 0 0 var(--bz-hover) ${HOVER_FRAME}` },
              // A pressed piece jumps to the pointer at its own size and leaves nothing behind.
              dragActivationDistance: 0,
              draggingPieceStyle: { transform: 'none' },
              draggingPieceGhostStyle: { opacity: 0 },
              showAnimations: animate,
              animationDurationInMs: 180,
            }}
          />
          <ArrowLayer
            arrows={drawing.arrows.length > 0 ? [...arrows, ...drawing.arrows] : arrows}
            columns={8}
            rows={8}
            cellOf={(square) => squareXY(square, orientation)}
          />
          {overlay}
          {(marks || coordinatesOnSquares) && <MarksLayer marks={marks} orientation={orientation} coordinates={!!coordinatesOnSquares} />}
          {flying.layer}
        </div>
      </div>
      <PromotionDialog
        choices={promotion?.pieces ?? null}
        renderPiece={(p) => pieces[`${promotion?.side === 'black' ? 'b' : 'w'}${p.toUpperCase()}`]?.()}
        onPick={promote}
        onCancel={() => setPromotion(null)}
      />
    </div>
  );
}

/**
 * Bezel sizes for a board `width` px wide: full size (as drawn on the canvas) from 360px, thinner on small boards.
 * Measured in JS rather than with container units: a size container would collapse in shrink-to-fit layouts (PiP).
 */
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
    // A twentieth of a square.
    '--bz-hover': `${(w * 0.0055).toFixed(1)}px`,
  } as CSSProperties;
}

const COORDS: CSSProperties = { fontWeight: 800, fontSize: 'var(--bz-coords)', lineHeight: 1 };

interface SquareStyleInput {
  chess: Chess;
  theme: BoardTheme;
  lastMove: { from: string; to: string } | null | undefined;
  selected: Square | null;
  targets: Target[];
  queue: readonly Premove[];
  dropped: Premove | null;
  /** Squares the player highlighted with a right click, by color. */
  highlights: Readonly<Record<string, string>>;
  extra: Record<string, CSSProperties> | undefined;
}

function buildSquareStyles(input: SquareStyleInput): Record<string, CSSProperties> {
  const { chess, theme, lastMove, selected, targets, queue, dropped, highlights, extra } = input;
  const styles: Record<string, CSSProperties> = {};
  const tint = (square: string, color: string) => {
    styles[square] = { ...styles[square], backgroundColor: color };
  };
  if (lastMove) {
    tint(lastMove.from, theme.highlight);
    tint(lastMove.to, theme.highlight);
  }
  if (chess.inCheck()) {
    const [king] = chess.findPiece({ type: 'k', color: chess.turn() });
    if (king) styles[king] = { ...styles[king], ...CHECK };
  }
  for (const { from, to } of queue) {
    tint(from, PREMOVE_TINT);
    tint(to, PREMOVE_TINT);
  }
  if (dropped) {
    tint(dropped.from, DROPPED_TINT);
    tint(dropped.to, DROPPED_TINT);
  }
  if (selected) {
    tint(selected, theme.highlight);
    for (const t of targets) styles[t.to] = { ...styles[t.to], ...(t.capture ? captureHint(theme.moveDot) : moveHint(theme.moveDot)) };
  }
  if (extra) for (const [sq, s] of Object.entries(extra)) styles[sq] = { ...styles[sq], ...s };
  // Last: a highlight covers whatever tint the square had. Dots, rings and the check mark aren't tints, so they stay.
  for (const [square, color] of Object.entries(highlights)) tint(square, color);
  return styles;
}

/** The position on the board, and the move into it when it was exactly `lastMove` played. */
interface Shown {
  fen: string;
  played: PlayedMove | null;
  /** Counts position changes, so each move's sound and effects play once. */
  nonce: number;
}

/**
 * Sound and effects for a move that just arrived: move, castle and check sounds, each capture going off on its
 * square with its tier's sound, and a promotion's twinkle right away when no piece flies in to show it.
 */
function usePlayedFx(
  shown: Shown,
  {
    fx,
    sounds,
    motion,
    squareEl,
    shake,
  }: { fx: BoardFx; sounds: boolean; motion: boolean; squareEl: (square: string) => Element | null; shake: { current: Element | null } },
): void {
  const handled = useRef(shown.nonce);
  // Runs after every render but acts once per position, before it paints, so blasts measure the squares as drawn.
  useLayoutEffect(() => {
    if (handled.current === shown.nonce) return;
    handled.current = shown.nonce;
    const played = shown.played;
    if (!played) return;
    const tier = played.blasts[0]?.tier;
    if (sounds) {
      if (played.sound !== 'capture') playSound(played.sound);
      // Without a pack a check that takes keeps just the check sound.
      if (tier && (played.sound === 'capture' || fx.pack)) playSound(fx.captureSound(tier));
    }
    for (const blast of played.blasts) fx.blast(squareEl(blast.square), blast.tier, { shake: shake.current });
    if (played.promotion && !motion) fx.promoted(squareEl(played.promotion.square), sounds);
  });
}

const GOOD_TINT = 'rgb(184 255 60 / 0.5)';
const BAD_TINT = 'rgb(255 95 109 / 0.5)';
const CIRCLE = 'rgb(60 224 255 / 0.95)';
const BOX = 'rgb(255 122 26 / 0.95)';

/** Learn marks and on-square coordinates as one SVG over the squares; it never takes pointer events. */
function MarksLayer({ marks, orientation, coordinates }: { marks?: BoardMarks; orientation: Side; coordinates: boolean }) {
  const tints = (squares: readonly string[] | undefined, fill: string) =>
    squares?.map((sq) => {
      const p = squareXY(sq, orientation);
      return p && <rect key={`${fill}${sq}`} x={p.x} y={p.y} width={1} height={1} fill={fill} />;
    });
  return (
    <svg aria-hidden viewBox="0 0 8 8" className="pointer-events-none absolute inset-0 size-full">
      {tints(marks?.good, GOOD_TINT)}
      {tints(marks?.bad, BAD_TINT)}
      {marks?.circles?.map((sq) => {
        const p = squareXY(sq, orientation);
        return p && <circle key={sq} cx={p.x + 0.5} cy={p.y + 0.5} r={0.4} fill="none" stroke={CIRCLE} strokeWidth={0.08} />;
      })}
      {marks?.box && (
        <g stroke={BOX} strokeWidth={0.08} strokeLinecap="round">
          {boxEdges(marks.box, orientation).map((e) => (
            <line key={`${e.x1},${e.y1},${e.x2},${e.y2}`} {...e} />
          ))}
        </g>
      )}
      {coordinates &&
        allSquares(orientation).map(({ square, x, y }) => (
          <text
            key={square}
            x={x + 0.5}
            y={y + 0.56}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={0.26}
            fontWeight={800}
            fill={BOARD_INK}
            opacity={0.45}
          >
            {square}
          </text>
        ))}
    </svg>
  );
}
