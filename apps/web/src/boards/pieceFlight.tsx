import { type CSSProperties, type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PieceRenderObject } from 'react-chessboard';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useSettings } from '@/stores/settings';
import { type Box, promotionStart } from './boardFx';
import { flightPose } from './flightPath';
import type { PieceKey } from './pieces';

/** How long a piece takes to fly between the board and a capture rail. */
export const FLIGHT_MS = 420;
/** A promoted piece that wasn't on a rail arcs in from beside the board: slow enough to enjoy. */
export const ARRIVAL_MS = 1000;
/** The same arc with Effects on Small. */
export const SMALL_ARRIVAL_MS = 600;

/** A piece flying between a board square and something off the board (a capture rail, or beside the board). */
export interface PieceFlight {
  /** Each id flies once; passing the same flight again does nothing. */
  id: string;
  piece: PieceKey;
  /** 'out': leaves `square` for the target. 'in': comes from the target and lands on `square`. */
  direction: 'out' | 'in';
  square: string;
  /** The element (or viewport box) off the board, looked up when the flight starts; nothing there, no flight. */
  target: () => Element | Box | null;
  /** 'in' only: the pawn that promoted, fading out on `square` (and hidden on `from`) while its piece flies in. */
  replaces?: { piece: PieceKey; from: string };
  /** Flight time; default `FLIGHT_MS`. */
  ms?: number;
  /** The piece twirls in with one full turn (a promotion arriving from beside the board). */
  twirl?: boolean;
}

/** Pieces fly only with piece animation on in Settings and no reduced motion asked for. */
export function usePieceMotion(): boolean {
  const animate = useSettings((s) => s.pieceAnimation);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  return animate && !reduced;
}

interface Running {
  flight: PieceFlight;
  /** The board square, in viewport pixels. */
  square: DOMRect;
  /** The rail piece (or the rail) off the board. It can move while the rail makes room, so the ghost follows it. */
  off: Element | Box;
}

const hideKey = (piece: string, square: string) => `${piece}@${square}`;

/**
 * Plays Board8's flights: a ghost piece in a fixed layer over the page, while the real piece on its
 * square stays hidden until the ghost has left (or arrived). `boardId` is the id given to react-chessboard;
 * `onLand` runs as each flight ends (a taken piece reaching its rail, a promoted piece reaching its square),
 * or at once for one that can't fly.
 */
export function useFlights(
  flights: readonly PieceFlight[] | undefined,
  boardId: string,
  pieces: PieceRenderObject,
  onLand?: (flight: PieceFlight) => void,
): { pieces: PieceRenderObject; layer: ReactNode } {
  const motion = usePieceMotion();
  const [running, setRunning] = useState<Running[]>([]);
  const played = useRef(new Set<string>());
  const land = useRef(onLand);
  land.current = onLand;

  // Layout effect: the rects are read in the same frame the new position is drawn, before anything paints.
  useLayoutEffect(() => {
    const fresh = (flights ?? []).filter((f) => !played.current.has(f.id));
    if (fresh.length === 0) return;
    for (const f of fresh) played.current.add(f.id);
    if (!motion) return;
    const started: Running[] = [];
    for (const flight of fresh) {
      const square = document.getElementById(`${boardId}-square-${flight.square}`)?.getBoundingClientRect();
      const off = flight.target();
      if (square && off) started.push({ flight, square, off });
      else land.current?.(flight);
    }
    if (started.length > 0) setRunning((r) => [...r, ...started]);
  }, [flights, motion, boardId]);

  const hidden = useMemo(() => {
    const keys = new Set<string>();
    for (const { flight } of running) {
      keys.add(hideKey(flight.piece, flight.square));
      if (flight.replaces) {
        keys.add(hideKey(flight.replaces.piece, flight.square));
        keys.add(hideKey(flight.replaces.piece, flight.replaces.from));
      }
    }
    return keys;
  }, [running]);

  const shown = useMemo(() => (hidden.size === 0 ? pieces : hidePieces(pieces, hidden)), [pieces, hidden]);

  const layer =
    running.length > 0 &&
    createPortal(
      running.map(({ flight, square, off }) => (
        <FlightGhost
          key={flight.id}
          square={square}
          off={off}
          inward={flight.direction === 'in'}
          ms={flight.ms}
          twirl={flight.twirl}
          piece={pieces[flight.piece]?.()}
          fade={flight.replaces && pieces[flight.replaces.piece]?.()}
          onDone={() => {
            land.current?.(flight);
            setRunning((r) => r.filter((x) => x.flight.id !== flight.id));
          }}
        />
      )),
      document.body,
    );
  return { pieces: shown, layer };
}

/** react-chessboard draws every piece through these renderers, so hiding one is a transparent wrapper. */
function hidePieces(pieces: PieceRenderObject, hidden: ReadonlySet<string>): PieceRenderObject {
  return Object.fromEntries(
    Object.entries(pieces).map(([key, render]) => [
      key,
      (props?: Parameters<typeof render>[0]) =>
        props?.square && hidden.has(hideKey(key, props.square)) ? (
          <div style={{ width: '100%', height: '100%', opacity: 0 }}>{render(props)}</div>
        ) : (
          render(props)
        ),
    ]),
  );
}

/** A promoted piece arcing in from beside `board` onto `square`, for boards that draw their own pieces (4 Player, Chaos). */
export interface Arrival {
  id: string;
  /** Names the square in `arriving`, where the board hides its piece while the arrival plays. */
  key: string;
  square: Element;
  board: Element;
  piece: ReactNode;
  /** The pawn that promoted, fading out on the square. */
  pawn: ReactNode;
  ms: number;
}

/**
 * Promotion arcs for boards that draw their own pieces: `start` one when the position changes (in a layout
 * effect, before paint), hide the piece on any square in `arriving` and render `layer` anywhere.
 */
export function useArrivals(onLand: (square: Element) => void): {
  start: (arrival: Arrival) => void;
  arriving: ReadonlySet<string>;
  layer: ReactNode;
} {
  const [running, setRunning] = useState<{ arrival: Arrival; square: DOMRect; off: Box }[]>([]);
  const land = useRef(onLand);
  land.current = onLand;
  const start = useCallback((arrival: Arrival) => {
    const square = arrival.square.getBoundingClientRect();
    const off = promotionStart(square, arrival.board.getBoundingClientRect());
    setRunning((r) => [...r, { arrival, square, off }]);
  }, []);
  const arriving = useMemo(() => new Set(running.map((r) => r.arrival.key)), [running]);
  const layer =
    running.length > 0 &&
    createPortal(
      running.map(({ arrival, square, off }) => (
        <FlightGhost
          key={arrival.id}
          square={square}
          off={off}
          inward
          ms={arrival.ms}
          twirl
          piece={arrival.piece}
          fade={arrival.pawn}
          onDone={() => {
            land.current(arrival.square);
            setRunning((r) => r.filter((x) => x.arrival.id !== arrival.id));
          }}
        />
      )),
      document.body,
    );
  return { start, arriving, layer };
}

const centerOf = (r: Box) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const rectOf = (off: Element | Box): Box => (off instanceof Element ? off.getBoundingClientRect() : off);

/**
 * One flying piece, drawn at the square's size and scaled to the rail piece at the rail end. It reads the
 * rail piece's place every frame, because the rail opens a slot for it during the flight.
 */
function FlightGhost({
  square,
  off,
  inward,
  ms = FLIGHT_MS,
  twirl = false,
  piece,
  fade,
  onDone,
}: {
  square: DOMRect;
  off: Element | Box;
  inward: boolean;
  ms?: number;
  twirl?: boolean;
  piece: ReactNode;
  fade?: ReactNode;
  onDone: () => void;
}) {
  const pieceRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a ghost plays its one flight when it mounts
  useLayoutEffect(() => {
    const tilt = off instanceof HTMLElement ? Number(off.dataset.tilt) || 0 : 0;
    const home = centerOf(square);
    let rail = rectOf(off);
    // A promotion arriving from beside the board: a higher, sweeter arc, rolling toward the board.
    const maxArc = twirl ? Math.max(48, square.height * 1.5) : undefined;
    const spin = twirl ? (rail.left < square.left ? -360 : 360) : 0;
    const begin = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const t = Math.min(1, (now - begin) / ms);
      // A piece landing follows its slot; one leaving the rail starts where it lay.
      if (!inward && (!(off instanceof Element) || off.isConnected)) rail = rectOf(off);
      const end = centerOf(rail);
      const pose = flightPose(t, {
        dx: end.x - home.x,
        dy: end.y - home.y,
        // An empty rail measures long and thin: its thickness stands for the piece.
        scale: Math.max(Math.min(rail.width, rail.height), 1) / Math.max(square.height, 1),
        tilt,
        inward,
        spin,
        maxArc,
      });
      if (pieceRef.current) {
        pieceRef.current.style.transform = `translate(${pose.x}px, ${pose.y}px) scale(${pose.scale}) rotate(${pose.rotate}deg)`;
      }
      if (fadeRef.current) fadeRef.current.style.opacity = String(1 - t);
      if (t < 1) {
        frame = requestAnimationFrame(draw);
        return;
      }
      onDone();
    };
    draw(begin);
    return () => cancelAnimationFrame(frame);
  }, []);

  const place: CSSProperties = {
    position: 'fixed',
    left: square.left,
    top: square.top,
    width: square.width,
    height: square.height,
    pointerEvents: 'none',
  };
  return (
    <>
      {fade && (
        <div ref={fadeRef} aria-hidden style={{ ...place, zIndex: 60 }}>
          {fade}
        </div>
      )}
      <div
        ref={pieceRef}
        aria-hidden
        style={{ ...place, zIndex: 61, transformOrigin: 'center', filter: 'drop-shadow(0 6px 4px rgb(0 0 0 / 0.4))' }}
      >
        {piece}
      </div>
    </>
  );
}
