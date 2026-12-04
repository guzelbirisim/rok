import type { ArmyId, PieceKind, Pocket } from '@rok/rules/chaos';
import { PIECES } from '@rok/rules/chaos';
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChaosPieceArt } from '@/boards/ChaosBoardPieces';
import { followPointer } from '@/boards/followPointer';
import { cn } from '@/lib/utils';

const ORDER: readonly PieceKind[] = ['p', 'n', 'b', 'r', 'q', 'a', 'c', 'w', 'm', 'd'];
/** The standard five always show (empty ones dimmed), like Bughouse; guests only once held. */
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
  size?: 'sm' | 'md';
  className?: string;
}

const SLOT = { sm: 'size-7', md: 'size-9' };
const PIECE_PX = { sm: 20, md: 28 };

/** Crazyhouse pocket: captured pieces ready to drop. Tap one then a square, or drag it onto the board. */
export function ChaosPocket({ pocket, owner, drops, picked = null, onPick, onDrop, size = 'md', className }: ChaosPocketProps) {
  const [drag, setDrag] = useState<{ kind: PieceKind; x: number; y: number } | null>(null);
  const stopGesture = useRef<(() => void) | null>(null);
  useEffect(() => () => stopGesture.current?.(), []);
  const kinds = ORDER.filter((kind) => ALWAYS.includes(kind) || (pocket[kind] ?? 0) > 0);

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
    <div role="toolbar" aria-label="Pocket" className={cn('flex flex-wrap items-center gap-x-2 gap-y-2 pt-1.5 pr-1.5', className)}>
      {kinds.map((kind) => {
        const count = pocket[kind] ?? 0;
        const usable = !!drops?.get(kind)?.length;
        const selected = picked === kind;
        return (
          <button
            key={kind}
            type="button"
            disabled={!usable}
            aria-pressed={usable ? selected : undefined}
            aria-label={`${count} ${PIECES[kind].name}${count === 1 ? '' : 's'}`}
            onPointerDown={usable ? (e) => press(kind, e) : undefined}
            onClick={usable ? (e) => e.detail === 0 && onPick?.(selected ? null : kind) : undefined}
            className={cn(
              'relative shrink-0 touch-none rounded-[10px] border-2 border-ink bg-card p-0.5 shadow-[0_3px_0_var(--ink)] outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60',
              SLOT[size],
              count === 0 && 'opacity-30 shadow-none grayscale',
              usable && 'cursor-grab bg-surface-2 hover:-translate-y-0.5',
              selected && '-translate-y-1 border-primary bg-primary/30 shadow-[0_3px_0_var(--primary-edge)]',
            )}
          >
            <ChaosPieceArt kind={kind} owner={owner} px={PIECE_PX[size]} />
            {count > 0 && (
              <span className="absolute -top-2 -right-2 grid size-4.5 place-items-center rounded-full border-2 border-ink bg-primary text-[10px] leading-none font-extrabold text-ink">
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
