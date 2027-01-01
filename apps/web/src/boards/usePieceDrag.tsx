import { type ReactNode, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HOVER_FRAME } from './boardDrawing';
import { followPointer } from './followPointer';

/** The right button's bit in `buttons`. */
const RIGHT_HELD = 2;

export interface PieceDrag {
  from: string;
  x: number;
  y: number;
  /** The square under the pointer; null off the board. */
  over: string | null;
}

export interface PieceDragOptions {
  /** Holds the squares, each marked with `data-square`. */
  board: () => HTMLElement | null;
  /**
   * The piece was let go over `to` (null off the board). `again`: it was already picked up before this press, so
   * letting go on its own square puts it down.
   */
  onDrop: (from: string, to: string | null, again: boolean) => void;
  /** The right button put the piece back. */
  onCancel: () => void;
}

/** Dragging pieces on the boards that draw their own squares: a piece comes along from the moment it's pressed. */
export function usePieceDrag(options: PieceDragOptions) {
  const [drag, setDrag] = useState<PieceDrag | null>(null);
  /** The last drag as `from-to`: that piece is already where it was dropped, so its move shouldn't slide in again. */
  const [dropped, setDropped] = useState<string | null>(null);
  const stopGesture = useRef<(() => void) | null>(null);
  useEffect(() => () => stopGesture.current?.(), []);
  // The position can change while a piece is held; letting go looks at the newest one.
  const latest = useRef(options);
  latest.current = options;

  function squareUnder(x: number, y: number): string | null {
    const board = latest.current.board();
    for (const el of document.elementsFromPoint(x, y)) {
      if (el instanceof HTMLElement && el.dataset.square !== undefined && board?.contains(el)) return el.dataset.square;
    }
    return null;
  }

  function start(event: ReactPointerEvent, from: string, again: boolean) {
    const follow = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => setDrag({ from, x, y, over: squareUnder(x, y) });
    const done = () => {
      stopGesture.current = null;
      setDrag(null);
    };
    const stop = followPointer(window, event.pointerId, {
      move(e) {
        // While one button is held, another going down arrives as a move, not as a press of its own.
        if (!((e.buttons ?? 0) & RIGHT_HELD)) return follow(e);
        stopGesture.current?.();
        latest.current.onCancel();
      },
      end(e) {
        const to = squareUnder(e.clientX, e.clientY);
        done();
        if (to !== null && to !== from) setDropped(`${from}-${to}`);
        latest.current.onDrop(from, to, again);
      },
      cancel: done,
    });
    stopGesture.current = () => {
      stop();
      done();
    };
    setDropped(null);
    follow(event);
  }

  return { drag, dropped, start, active: () => stopGesture.current !== null };
}

/** The held piece, centered on the pointer at its size on the board. */
export function DraggedPiece({ drag, px, children }: { drag: PieceDrag; px: number; children: ReactNode }) {
  // On the body: a transformed ancestor would turn `fixed` into "relative to that ancestor".
  return createPortal(
    <div
      className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2"
      style={{ left: drag.x, top: drag.y, width: px, height: px }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** Frames the square a held piece is over. */
export function HoverFrame({ px }: { px: number }) {
  return <span className="pointer-events-none absolute inset-0" style={{ boxShadow: `inset 0 0 0 ${px * 0.05}px ${HOVER_FRAME}` }} />;
}
