import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { ARROW_COLORS, colorFor, HIGHLIGHT_COLORS, NO_DRAWING, toggleArrow, toggleHighlight } from './boardDrawing';

const RIGHT = 2;

export interface BoardDrawingOptions {
  columns: number;
  rows: number;
  /** The square drawn at a cell (0, 0 is top left); null where the board has none. */
  squareAt: (col: number, row: number) => string | null;
  /** The position shown: a new one wipes the drawing. */
  position: string;
  /** The right button went down. Return true when it cancelled something: then it doesn't draw as well. */
  onRightPress?: () => boolean;
}

/**
 * Drawing on a board with the right mouse button, like chess.com: click a square to highlight it, drag to draw an
 * arrow (it appears on release, in the color of the key held then: Ctrl, Shift or Alt), left-click to wipe it all.
 * A left press or a new position while the right button is down calls that one off. Spread `handlers` on the
 * element that holds exactly the squares and draw `arrows` with `ArrowLayer`.
 */
export function useBoardDrawing({ columns, rows, squareAt, position, onRightPress }: BoardDrawingOptions) {
  const [drawing, setDrawing] = useState(NO_DRAWING);
  const stopGesture = useRef<(() => void) | null>(null);
  const touched = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new position ends the gesture, and so does unmounting.
  useEffect(() => () => stopGesture.current?.(), [position]);

  const [shown, setShown] = useState(position);
  if (shown !== position) {
    setShown(position);
    setDrawing(NO_DRAWING);
  }

  function startDrawing(e: MouseEvent<HTMLElement>) {
    if (e.button === 0) stopGesture.current?.();
    if (e.button !== RIGHT || onRightPress?.()) return;
    const board = e.currentTarget.getBoundingClientRect();
    const under = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      const col = Math.floor(((clientX - board.left) / board.width) * columns);
      const row = Math.floor(((clientY - board.top) / board.height) * rows);
      return col >= 0 && col < columns && row >= 0 && row < rows ? squareAt(col, row) : null;
    };
    const from = under(e);
    if (!from) return;
    stopGesture.current?.();

    const stop = () => {
      window.removeEventListener('mouseup', up);
      stopGesture.current = null;
    };
    const up = (ev: globalThis.MouseEvent) => {
      if (ev.button !== RIGHT) return;
      stop();
      const to = under(ev);
      if (to === from) setDrawing((d) => toggleHighlight(d, from, colorFor(HIGHLIGHT_COLORS, ev)));
      else if (to) setDrawing((d) => toggleArrow(d, { startSquare: from, endSquare: to, color: colorFor(ARROW_COLORS, ev) }));
    };
    window.addEventListener('mouseup', up);
    stopGesture.current = stop;
  }

  return {
    highlights: drawing.highlights,
    arrows: drawing.arrows,
    /** The last press was a finger or a pen. They have no right button, so tapping elsewhere cancels premoves there. */
    byTouch: () => touched.current,
    handlers: {
      // Capture: squares and overlays handle (and may stop) these themselves.
      onPointerDownCapture: (e: { button: number; pointerType: string }) => {
        touched.current = e.pointerType !== 'mouse';
        if (e.button === 0) setDrawing(NO_DRAWING);
      },
      onMouseDownCapture: startDrawing,
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    },
  };
}
