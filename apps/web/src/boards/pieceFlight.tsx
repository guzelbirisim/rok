import { type CSSProperties, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PieceRenderObject } from 'react-chessboard';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useSettings } from '@/stores/settings';
import { flightPose } from './flightPath';
import type { PieceKey } from './pieces';

/** How long a piece takes to fly between the board and a capture rail. */
export const FLIGHT_MS = 420;

/** A piece flying between a board square and something off the board (a capture rail). */
export interface PieceFlight {
  /** Each id flies once; passing the same flight again does nothing. */
  id: string;
  piece: PieceKey;
  /** 'out': leaves `square` for the target. 'in': comes from the target and lands on `square`. */
  direction: 'out' | 'in';
  square: string;
  /** The element off the board, looked up when the flight starts; no element, no flight. */
  target: () => Element | null;
  /** 'in' only: the pawn that promoted, fading out on `square` (and hidden on `from`) while its piece flies in. */
  replaces?: { piece: PieceKey; from: string };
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
  off: Element;
}

const hideKey = (piece: string, square: string) => `${piece}@${square}`;

/**
 * Plays Board8's flights: a ghost piece in a fixed layer over the page, while the real piece on its
 * square stays hidden until the ghost has left (or arrived). `boardId` is the id given to react-chessboard;
 * `onLand` runs when a taken piece lands on its rail (the board's soft clack).
 */
export function useFlights(
  flights: readonly PieceFlight[] | undefined,
  boardId: string,
  pieces: PieceRenderObject,
  onLand?: () => void,
): { pieces: PieceRenderObject; layer: ReactNode } {
  const motion = usePieceMotion();
  const [running, setRunning] = useState<Running[]>([]);
  const played = useRef(new Set<string>());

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
      if (!square || !off) continue;
      started.push({ flight, square, off });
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

  const done = (id: string) => setRunning((r) => r.filter((x) => x.flight.id !== id));
  const layer =
    running.length > 0 &&
    createPortal(
      running.map((r) => (
        <Ghost
          key={r.flight.id}
          run={r}
          render={pieces}
          onDone={() => {
            if (r.flight.direction === 'out') onLand?.();
            done(r.flight.id);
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

const centerOf = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/**
 * One flying piece, drawn at the square's size and scaled to the rail piece at the rail end. It reads the
 * rail piece's place every frame, because the rail opens a slot for it during the flight.
 */
function Ghost({ run, render, onDone }: { run: Running; render: PieceRenderObject; onDone: () => void }) {
  const pieceRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const { flight, square, off } = run;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a ghost plays its one flight when it mounts
  useLayoutEffect(() => {
    const inward = flight.direction === 'in';
    const tilt = off instanceof HTMLElement ? Number(off.dataset.tilt) || 0 : 0;
    const home = centerOf(square);
    let rail = off.getBoundingClientRect();
    const begin = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const t = Math.min(1, (now - begin) / FLIGHT_MS);
      // A piece landing follows its slot; one leaving the rail starts where it lay.
      if (!inward && off.isConnected) rail = off.getBoundingClientRect();
      const end = centerOf(rail);
      const pose = flightPose(t, {
        dx: end.x - home.x,
        dy: end.y - home.y,
        // An empty rail measures long and thin: its thickness stands for the piece.
        scale: Math.max(Math.min(rail.width, rail.height), 1) / Math.max(square.height, 1),
        tilt,
        inward,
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
      {flight.replaces && (
        <div ref={fadeRef} aria-hidden style={{ ...place, zIndex: 60 }}>
          {render[flight.replaces.piece]?.()}
        </div>
      )}
      <div
        ref={pieceRef}
        aria-hidden
        style={{ ...place, zIndex: 61, transformOrigin: 'center', filter: 'drop-shadow(0 6px 4px rgb(0 0 0 / 0.4))' }}
      >
        {render[flight.piece]?.()}
      </div>
    </>
  );
}
