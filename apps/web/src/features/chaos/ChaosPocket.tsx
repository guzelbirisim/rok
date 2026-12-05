import { useLingui } from '@lingui/react/macro';
import type { ArmyId, PieceKind, Pocket } from '@rok/rules/chaos';
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChaosPieceArt } from '@/boards/ChaosBoardPieces';
import { followPointer } from '@/boards/followPointer';
import { cn } from '@/lib/utils';
import { PIECE_NAMES } from './labels';
import { landedPocket, type PocketFlight } from './pocketFlights';

const ORDER: readonly PieceKind[] = ['p', 'n', 'b', 'r', 'q', 'a', 'c', 'w', 'm', 'd'];
/** The standard five always show (empty ones dimmed), like Bughouse; guests only once held or on their way. */
const ALWAYS: readonly PieceKind[] = ['p', 'n', 'b', 'r', 'q'];
const DRAG_SLOP = 6;

export interface ChaosPocketProps {
  pocket: Pocket;
  owner: ArmyId;
  /** Kinds that can be dropped now, with their squares; absent: just showing what they hold. */
  drops?: ReadonlyMap<PieceKind, readonly number[]>;
  /** The kind picked by a tap. */
  picked?: PieceKind | null;
  onPick?: (kind: PieceKind | null) => void;
  /** A drag released over a board square. */
  onDrop?: (kind: PieceKind, square: number) => void;
  /** Captured pieces still flying in: their slots fill when they land. */
  flying?: readonly PocketFlight[];
  /** Your turn with pieces to drop: the full slots breathe. */
  pulse?: boolean;
  /** `lg` for your own pocket, `sm` for the other side's. */
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SLOT = { sm: 'size-7 rounded-[8px]', md: 'size-9 rounded-[10px]', lg: 'size-12 rounded-[12px]' };
const PIECE_PX = { sm: 20, md: 28, lg: 40 };
const BADGE = {
  sm: 'size-4 text-[9px] -top-1.5 -right-1.5',
  md: 'size-4.5 text-[10px] -top-2 -right-2',
  lg: 'size-6 text-xs -top-2 -right-2',
};
const NO_FLIGHTS: readonly PocketFlight[] = [];

/** Crazyhouse pocket: captured pieces ready to drop. Tap one then a square, or drag it onto the board. */
export function ChaosPocket({
  pocket,
  owner,
  drops,
  picked = null,
  onPick,
  onDrop,
  flying = NO_FLIGHTS,
  pulse = false,
  size = 'md',
  className,
}: ChaosPocketProps) {
  const { t } = useLingui();
  const [drag, setDrag] = useState<{ kind: PieceKind; x: number; y: number } | null>(null);
  const stopGesture = useRef<(() => void) | null>(null);
  useEffect(() => () => stopGesture.current?.(), []);
  const shown = landedPocket(pocket, owner, flying);
  const kinds = ORDER.filter((kind) => ALWAYS.includes(kind) || (pocket[kind] ?? 0) > 0);

  // A slot that just grew pops once: remembered per kind until its count changes again.
  const before = useRef<Pocket | null>(null);
  const popped = useRef(new Map<PieceKind, number>());
  for (const kind of kinds) {
    const count = shown[kind] ?? 0;
    if (before.current && count > (before.current[kind] ?? 0)) popped.current.set(kind, count);
  }
  useEffect(() => {
    before.current = shown;
  });

  function press(kind: PieceKind, event: ReactPointerEvent) {
    if (event.button !== 0 || stopGesture.current) return;
    event.preventDefault();
    const start = { x: event.clientX, y: event.clientY };
    let moved = false;
    const done = () => {
      stopGesture.current = null;
      setDrag(null);
    };
    const stop = followPointer(window, event.pointerId, {
      move(e) {
        if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_SLOP) return;
        moved = true;
        onPick?.(kind);
        setDrag({ kind, x: e.clientX, y: e.clientY });
      },
      end(e) {
        done();
        if (!moved) {
          onPick?.(picked === kind ? null : kind);
          return;
        }
        onPick?.(null);
        const square = document
          .elementsFromPoint(e.clientX, e.clientY)
          .map((el) => (el instanceof HTMLElement ? el.dataset.square : undefined))
          .find((s) => s !== undefined);
        if (square !== undefined && drops?.get(kind)?.includes(Number(square))) onDrop?.(kind, Number(square));
      },
      cancel: done,
    });
    stopGesture.current = () => {
      stop();
      done();
    };
  }

  return (
    <div
      role="toolbar"
      aria-label={drops ? t`Your pocket` : t`Pocket`}
      data-pocket={owner}
      className={cn('flex flex-wrap items-center gap-x-2 gap-y-2.5 pt-2 pr-2', size === 'lg' && 'gap-x-2.5', className)}
    >
      {kinds.map((kind) => {
        const count = shown[kind] ?? 0;
        const name = t(PIECE_NAMES[kind]);
        const usable = count > 0 && !!drops?.get(kind)?.length;
        const selected = picked === kind;
        const pop = count > 0 && popped.current.get(kind) === count;
        return (
          <button
            key={kind}
            type="button"
            disabled={!usable}
            data-pocket-slot={`${owner}-${kind}`}
            aria-pressed={usable ? selected : undefined}
            aria-label={t`${name}: ${count}`}
            onPointerDown={usable ? (e) => press(kind, e) : undefined}
            onClick={usable ? (e) => e.detail === 0 && onPick?.(selected ? null : kind) : undefined}
            className={cn(
              'relative shrink-0 touch-none border-2 border-ink bg-card p-0.5 shadow-[0_3px_0_var(--ink)] outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60',
              SLOT[size],
              count === 0 && 'opacity-30 shadow-none grayscale',
              usable && 'cursor-grab bg-surface-2 hover:-translate-y-0.5',
              usable && pulse && !picked && 'ring-3 ring-primary/70 motion-safe:animate-[low-time_1.6s_ease-in-out_infinite]',
              selected && '-translate-y-1 border-primary bg-primary/30 shadow-[0_3px_0_var(--primary-edge)]',
            )}
          >
            <span key={pop ? `art-${count}` : 'art'} className={cn('block size-full', pop && 'animate-streak-bump')}>
              <ChaosPieceArt kind={kind} owner={owner} px={PIECE_PX[size]} />
            </span>
            {count > 0 && (
              <span
                key={`count-${count}`}
                className={cn(
                  'absolute grid place-items-center rounded-full border-2 border-ink bg-primary leading-none font-extrabold text-ink',
                  BADGE[size],
                  pop && 'animate-star-pop',
                )}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
      {drag &&
        createPortal(
          <div
            className="pointer-events-none fixed z-50 size-14 -translate-x-1/2 -translate-y-1/2 drop-shadow-lg"
            style={{ left: drag.x, top: drag.y }}
          >
            <ChaosPieceArt kind={drag.kind} owner={owner} />
          </div>,
          document.body,
        )}
    </div>
  );
}
