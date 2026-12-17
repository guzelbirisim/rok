import { type ArmyId, decodeBoard, geometryOf, shapeOf } from '@rok/rules/chaos';
import type { ChaosDuelView } from '@rok/shared';
import { type CSSProperties, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChaosPieceArt } from '@/boards/ChaosBoardPieces';
import { usePieceMotion } from '@/boards/pieceFlight';
import { type PocketFlight, type PocketSnapshot, pocketFlights } from './pocketFlights';

/** Long enough to see the piece turn over on its way, short enough not to hold up the next move. */
const FLIGHT_MS = 700;
const NO_FLIGHTS: readonly PocketFlight[] = [];

interface Running {
  flight: PocketFlight;
  start: DOMRect;
  end: DOMRect;
}

/**
 * Crazyhouse captures fly into the capturer's pocket, turning to its colors on the way. Only a move
 * that arrives live flies: loading a game, reduced motion and piece animation off never do.
 * `flying` holds pieces still in the air (their pocket slots wait for them); render `layer` anywhere.
 */
export function usePocketFlights(game: ChaosDuelView, bottom: ArmyId): { flying: readonly PocketFlight[]; layer: ReactNode } {
  const motion = usePieceMotion();
  const board = game.board;
  const crazyhouse = game.config.variant === 'crazyhouse';
  const geometry = geometryOf(shapeOf(game.config));
  const snapshot = useMemo<PocketSnapshot | null>(
    () =>
      board && crazyhouse
        ? { cells: decodeBoard(geometry, board.board), pockets: new Map(board.armies.map((a) => [a.id, a.pocket])) }
        : null,
    [board, crazyhouse, geometry],
  );
  const [running, setRunning] = useState<Running[]>([]);
  const previous = useRef({ ply: game.ply, snapshot, bottom });

  // Layout effect: rects are read before the new position paints, so nothing flickers.
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { ply: game.ply, snapshot, bottom };
    // The old flight paths now point at the wrong pocket. Land those pieces immediately.
    if (before.bottom !== bottom) setRunning((r) => (r.length ? [] : r));
    if (!motion || !snapshot || !before.snapshot || game.ply !== before.ply + 1) return;
    const started: Running[] = [];
    for (const flight of pocketFlights(before.snapshot, snapshot, board?.lastMove?.to ?? null, game.ply)) {
      const start = document.querySelector(`[data-chaos-board] [data-square="${flight.from}"]`)?.getBoundingClientRect();
      const end = (
        document.querySelector(`[data-pocket-slot="${flight.owner}-${flight.kind}"]`) ??
        document.querySelector(`[data-pocket="${flight.owner}"]`)
      )?.getBoundingClientRect();
      if (start && end) started.push({ flight, start, end });
    }
    if (started.length > 0) setRunning((r) => [...r, ...started]);
  }, [snapshot, game.ply, motion, board, bottom]);

  const flying = useMemo(() => (running.length === 0 ? NO_FLIGHTS : running.map((r) => r.flight)), [running]);
  const layer =
    running.length > 0 &&
    createPortal(
      running.map((r) => (
        <Ghost key={r.flight.id} run={r} onDone={() => setRunning((all) => all.filter((x) => x.flight.id !== r.flight.id))} />
      )),
      document.body,
    );
  return { flying, layer };
}

const centerOf = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const FACE: CSSProperties = { position: 'absolute', inset: 0, backfaceVisibility: 'hidden' };

/** The captured piece: lifts off its square, turns over into the new owner's colors and lands in the pocket slot. */
function Ghost({ run, onDone }: { run: Running; onDone: () => void }) {
  const travel = useRef<HTMLDivElement>(null);
  const flip = useRef<HTMLDivElement>(null);
  const { flight, start, end } = run;
  const a = centerOf(start);
  const b = centerOf(end);
  const scale = Math.max(end.height, 1) / Math.max(start.height, 1);
  // The path bows up (or down, flying to the top pocket) so the turn reads as a toss.
  const bow = Math.max(24, start.height * 0.8) * (b.y < a.y ? 1 : -1);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a ghost plays its one flight when it mounts
  useLayoutEffect(() => {
    const options: KeyframeAnimationOptions = { duration: FLIGHT_MS, easing: 'cubic-bezier(0.45, 0, 0.3, 1)', fill: 'both' };
    const fly = travel.current?.animate(
      [
        { transform: 'translate(0px, 0px) scale(1)' },
        { transform: `translate(${(b.x - a.x) * 0.35}px, ${(b.y - a.y) * 0.35 - bow}px) scale(1.25)`, offset: 0.35 },
        { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${scale})` },
      ],
      options,
    );
    const turn = flip.current?.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], {
      ...options,
      duration: FLIGHT_MS * 0.6,
      delay: FLIGHT_MS * 0.1,
    });
    let live = true;
    void Promise.all([fly?.finished, turn?.finished]).then(
      () => live && onDone(),
      () => undefined,
    );
    return () => {
      live = false;
      fly?.cancel();
      turn?.cancel();
    };
  }, []);

  return (
    <div
      ref={travel}
      aria-hidden
      style={{
        position: 'fixed',
        left: start.left,
        top: start.top,
        width: start.width,
        height: start.height,
        zIndex: 61,
        pointerEvents: 'none',
        perspective: 400,
      }}
    >
      <div ref={flip} style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d' }}>
        <div style={FACE}>
          <ChaosPieceArt kind={flight.piece.kind} owner={flight.piece.army} px={start.width} />
        </div>
        <div style={{ ...FACE, transform: 'rotateY(180deg)' }}>
          <ChaosPieceArt kind={flight.kind} owner={flight.owner} px={start.width} />
        </div>
      </div>
    </div>
  );
}
