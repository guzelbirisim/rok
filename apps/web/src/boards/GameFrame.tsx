import { type CSSProperties, type ReactNode, useLayoutEffect, useState } from 'react';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { boardSizeFor, heightLeft } from './frameLayout';

export interface GameFrameProps {
  /** The board. Render it at 100% of its box, e.g. `<Board8 reserve={0} className="w-full" … />`. */
  board: ReactNode;
  /** Row above the board (usually the opponent's PlayerCard). */
  top?: ReactNode;
  /** Row below the board (usually your PlayerCard). */
  bottom?: ReactNode;
  /** Buttons under everything (resign, draw, flip). They wrap on narrow screens. */
  controls?: ReactNode;
  /** A column beside the board (seats, move list). Shown whenever passed (the caller decides when there is room); never in picture-in-picture. */
  side?: ReactNode;
  /** A column on the board's left (players, a bot card). Same rules as `side`. */
  left?: ReactNode;
  className?: string;
}

/** Vertical gap between the stacked rows (Tailwind gap-3): room for the ink edge below a panel or button row. */
const ROW_GAP = 12;
/** Narrowest player row next to a small board. */
const ROW_MIN_WIDTH = 320;

/**
 * Game screen layout that sizes the board from the space actually left over. It fills the viewport
 * below its own top edge (above the shell's tab bar), measures the rows it stacks (players, controls)
 * and draws the biggest square that still fits, so nothing scrolls. Picture-in-picture puts the board
 * on the left at full height with the rows beside it.
 */
export function GameFrame(props: GameFrameProps) {
  return useIsCompact() ? <CompactFrame {...props} /> : <StackedFrame {...props} />;
}

function StackedFrame({ board, top, bottom, controls, side, left, className }: GameFrameProps) {
  const [frameRef, offsetTop] = useOffsetTop();
  const [columnRef, column] = useElementSize<HTMLDivElement>();
  const [topRef, topBox] = useElementSize<HTMLDivElement>();
  const [bottomRef, bottomBox] = useElementSize<HTMLDivElement>();
  const [controlsRef, controlsBox] = useElementSize<HTMLDivElement>();
  const rows = [top && topBox.height, bottom && bottomBox.height, controls && controlsBox.height].filter(
    (h): h is number => typeof h === 'number',
  );
  const size = column.width > 0 ? boardSizeFor(column.width, heightLeft(column.height, rows, ROW_GAP), false) : 0;
  // Rows line up with the board, but never get too narrow for a name and a clock.
  const rowStyle = { maxWidth: size > 0 ? Math.max(size, ROW_MIN_WIDTH) : undefined };

  return (
    <div
      ref={frameRef}
      style={{ '--frame-top': `${offsetTop}px` } as CSSProperties}
      className={cn(
        'grid h-[max(16rem,calc(100dvh-var(--frame-top)-var(--shell-bottom)))] grid-cols-1 gap-4 lg:gap-7',
        side && !left && 'grid-cols-[minmax(0,1fr)_minmax(14rem,22rem)]',
        left && !side && 'grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)]',
        left && side && 'grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)_minmax(13rem,19rem)]',
        className,
      )}
    >
      {/* p-1 pb-2 leaves room for panel glows and ink edges, which overflow-hidden would clip. */}
      {left && <aside className="flex min-h-0 min-w-0 flex-col justify-center gap-3 overflow-hidden p-1 pb-2">{left}</aside>}
      <div ref={columnRef} className="flex min-h-0 min-w-0 flex-col items-center justify-center gap-3">
        {top && (
          <div ref={topRef} className="w-full" style={rowStyle}>
            {top}
          </div>
        )}
        {size > 0 && (
          <div className="shrink-0" style={{ width: size, height: size }}>
            {board}
          </div>
        )}
        {bottom && (
          <div ref={bottomRef} className="w-full" style={rowStyle}>
            {bottom}
          </div>
        )}
        {controls && (
          <div ref={controlsRef} className="flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-3">
            {controls}
          </div>
        )}
      </div>
      {side && <aside className="flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden p-1 pb-2">{side}</aside>}
    </div>
  );
}

function CompactFrame({ board, top, bottom, controls, className }: GameFrameProps) {
  const [frameRef, frame] = useElementSize<HTMLDivElement>();
  // p-1.5 on both sides plus the gap to the info column.
  const size = frame.width > 0 ? boardSizeFor(frame.width - 20, frame.height - 12, true) : 0;
  return (
    <div ref={frameRef} className={cn('flex h-dvh gap-2 overflow-hidden p-1.5', className)}>
      {size > 0 && (
        <div className="shrink-0 self-center" style={{ width: size, height: size }}>
          {board}
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 overflow-hidden">
        {top}
        {bottom}
        {controls && <div className="flex flex-wrap gap-1.5">{controls}</div>}
      </div>
    </div>
  );
}

/** Callback ref plus the element's distance from the top of the page, refreshed on resize and when rows above it change. */
function useOffsetTop(): [(el: HTMLDivElement | null) => void, number] {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => setTop(Math.round(element.getBoundingClientRect().top + window.scrollY));
    // Rows above the frame (a tip banner, a header that wraps) move it without resizing the window.
    const above = new ResizeObserver(measure);
    const watchAbove = () => {
      above.disconnect();
      for (let row = element.previousElementSibling; row; row = row.previousElementSibling) above.observe(row);
      measure();
    };
    watchAbove();
    const rows = new MutationObserver(watchAbove);
    if (element.parentElement) rows.observe(element.parentElement, { childList: true });
    window.addEventListener('resize', measure);
    return () => {
      above.disconnect();
      rows.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [element]);
  return [setElement, top];
}
