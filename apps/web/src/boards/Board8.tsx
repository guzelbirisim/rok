import { type MoveInput, moveToUci, type Side, sideOf } from '@rok/rules';
import { Chess, type Move, type Square } from 'chess.js';
import { type CSSProperties, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Arrow, Chessboard, type PieceDropHandlerArgs, type SquareHandlerArgs } from 'react-chessboard';
import { playSound } from '@/lib/sound';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings';
import { promotionStart } from './boardFx';
import { allSquares, type BoardMarks, boxEdges, squareXY } from './boardMarks';
import { type PlayedMove, playedBetween } from './moveSound';
import { PromotionDialog, type PromotionPiece } from './PromotionDialog';
import { ARRIVAL_MS, type PieceFlight, useFlights, usePieceMotion } from './pieceFlight';
import { type PieceKey, usePieces } from './pieces';
import { premoveTargets } from './premove';
import { BOARD_INK, BOARD_THEMES, type BoardTheme, squareLook } from './themes';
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
const target = (dot: string): CSSProperties => ({ backgroundImage: `radial-gradient(circle closest-side, ${dot} 30%, transparent 32%)` });
const captureTarget = (dot: string): CSSProperties => ({
  backgroundImage: `radial-gradient(circle closest-side, transparent 70%, ${dot} 72%, ${dot} 88%, transparent 90%)`,
});
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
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

  // A new position (opponent moved, or ours was accepted) clears any half-made move. When it is exactly
  // `lastMove` played (live, or one step forward in a replay), that move gets its sound and effects.
  const [shown, setShown] = useState<Shown>({ fen, played: null, nonce: 0 });
  if (shown.fen !== fen) {
    setShown({ fen, played: lastMove ? playedBetween(shown.fen, fen, lastMove) : null, nonce: shown.nonce + 1 });
    setSelected(null);
    setPromotion(null);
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
    else if (sounds) playSound('click', { rate: 0.8 });
  });
  const pieces = flying.pieces;

  usePlayedFx(shown, { fx, sounds, motion, squareEl, shake: bezelRef });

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
    if (square) onSquareTap?.(square);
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
        <div className="relative overflow-hidden" style={{ borderRadius: 'var(--bz-inner-radius)', boxShadow: theme.glow }}>
          <Chessboard
            options={{
              id,
              position: fen,
              boardOrientation: orientation,
              pieces,
              allowDragging: canMove || premoving,
              canDragPiece: ({ square }) => canPickUp(square),
              onPieceDrag: ({ square }) => setSelected(square as Square | null),
              onPieceDrop,
              onSquareClick,
              onSquareRightClick: () => premove?.set(null),
              squareStyles: styles,
              arrows: shownArrows,
              darkSquareStyle: { ...squareLook(theme, true), boxShadow: `inset 0 -3px 0 ${theme.darkShade}` },
              lightSquareStyle: { ...squareLook(theme, false), boxShadow: `inset 0 -3px 0 ${theme.lightShade}` },
              showNotation: false,
              dropSquareStyle: { boxShadow: 'inset 0 0 0 4px rgb(255 255 255 / 0.75)' },
              showAnimations: animate,
              animationDurationInMs: 200,
            }}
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
  } as CSSProperties;
}

const COORDS: CSSProperties = { fontWeight: 800, fontSize: 'var(--bz-coords)', lineHeight: 1 };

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
    for (const t of targets) styles[t.to] = { ...styles[t.to], ...(t.capture ? captureTarget(theme.moveDot) : target(theme.moveDot)) };
  }
  if (extra) for (const [sq, s] of Object.entries(extra)) styles[sq] = { ...styles[sq], ...s };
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
