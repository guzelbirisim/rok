import { type CSSProperties, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PieceRenderObject } from 'react-chessboard';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useSettings } from '@/stores/settings';
import type { PieceKey } from './pieces';

/** How long a piece takes to fly between the board and a capture tray. */
export const FLIGHT_MS = 350;

/** A piece flying between a board square and something off the board (a capture tray). */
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
  /** Where the ghost starts and ends, in viewport pixels. */
  start: DOMRect;
  end: DOMRect;
}

const hideKey = (piece: string, square: string) => `${piece}@${square}`;

/**
 * Plays Board8's flights: a ghost piece in a fixed layer over the page, while the real piece on its
 * square stays hidden until the ghost has left (or arrived). `boardId` is the id given to react-chessboard.
 */
export function useFlights(
  flights: readonly PieceFlight[] | undefined,
  boardId: string,
  pieces: PieceRenderObject,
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
      const onBoard = document.getElementById(`${boardId}-square-${flight.square}`)?.getBoundingClientRect();
      const off = flight.target()?.getBoundingClientRect();
      if (!onBoard || !off) continue;
      started.push(flight.direction === 'out' ? { flight, start: onBoard, end: off } : { flight, start: off, end: onBoard });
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
      running.map((r) => <Ghost key={r.flight.id} run={r} render={pieces} onDone={() => done(r.flight.id)} />),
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

/** One flying piece, drawn at the square's size and scaled to the tray icon at the tray end. */
function Ghost({ run, render, onDone }: { run: Running; render: PieceRenderObject; onDone: () => void }) {
  const pieceRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const { flight, start, end } = run;
  // The ghost box is the square; the tray end is a scaled copy of it.
  const box = flight.direction === 'out' ? start : end;
  const other = flight.direction === 'out' ? end : start;
  // An empty tray measures 0 wide: use its height for the icon size.
  const scale = Math.max(other.height, 1) / Math.max(box.height, 1);
  const a = centerOf(box);
  const b = centerOf(other);
  const away = `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${scale})`;
  const home = 'translate(0px, 0px) scale(1)';

  // biome-ignore lint/correctness/useExhaustiveDependencies: a ghost plays its one flight when it mounts
  useLayoutEffect(() => {
    const options: KeyframeAnimationOptions = { duration: FLIGHT_MS, easing: 'ease-out', fill: 'both' };
    const keyframes = flight.direction === 'out' ? [{ transform: home }, { transform: away }] : [{ transform: away }, { transform: home }];
    const fly = pieceRef.current?.animate(keyframes, options);
    const fade = fadeRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], options);
    let live = true;
    void Promise.all([fly?.finished, fade?.finished]).then(
      () => live && onDone(),
      () => undefined,
    );
    return () => {
      live = false;
      fly?.cancel();
      fade?.cancel();
    };
  }, []);

  const place: CSSProperties = {
    position: 'fixed',
    left: box.left,
    top: box.top,
    width: box.width,
    height: box.height,
    pointerEvents: 'none',
  };
  return (
    <>
      {flight.replaces && (
        <div ref={fadeRef} aria-hidden style={{ ...place, zIndex: 60 }}>
          {render[flight.replaces.piece]?.()}
        </div>
      )}
      <div ref={pieceRef} aria-hidden style={{ ...place, zIndex: 61, transformOrigin: 'center' }}>
        {render[flight.piece]?.()}
      </div>
    </>
  );
}
