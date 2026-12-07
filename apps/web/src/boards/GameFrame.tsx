import { type CSSProperties, type ReactNode, useLayoutEffect, useState } from 'react';
import { useElementSize } from '@/lib/useElementSize';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { CaptureRail, LeadChip } from './CaptureRail';
import type { Rails, TrayView } from './captureTrays';
import { boardSizeFor, fitBoardWithRails, heightLeft, type RailFit, railsAcross } from './frameLayout';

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
  /**
   * The captured pieces of both sides (`railsFor` in `captureTrays`), lying around the board: along its sides
   * where there is room sideways, otherwise slim rails above and below it in the height the board leaves over,
   * so the board keeps its size. Picture-in-picture shows just the leads.
   */
  rails?: Rails;
  className?: string;
}

/** Vertical gap between the stacked rows (Tailwind gap-3): room for the ink edge below a panel or button row. */
const ROW_GAP = 12;
/** Narrowest player row next to a small board. */
const ROW_MIN_WIDTH = 320;
/**
 * The columns beside the board. p-1 pb-2 leaves room for panel glows and ink edges. When a column holds
 * more than fits (a tip banner on a short screen), it scrolls by itself instead of cutting rows off, and the
 * left one centers only while it fits (`justify-center-safe`), so its top (the game's title) never goes out of reach.
 */
const COLUMN = 'flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto overscroll-contain p-1 pb-2 [scrollbar-width:thin]';

/**
 * Game screen layout that sizes the board from the space actually left over. It fills the viewport
 * below its own top edge (above the shell's tab bar), measures the rows it stacks (players, controls)
 * and draws the biggest square that still fits, so nothing scrolls. Picture-in-picture puts the board
 * on the left at full height with the rows beside it.
 */
export function GameFrame(props: GameFrameProps) {
  return useIsCompact() ? <CompactFrame {...props} /> : <StackedFrame {...props} />;
}

function StackedFrame({ board, top, bottom, controls, side, left, rails, className }: GameFrameProps) {
  const [frameRef, offsetTop] = useOffsetTop();
  const [columnRef, column] = useElementSize<HTMLDivElement>();
  const [topRef, topBox] = useElementSize<HTMLDivElement>();
  const [bottomRef, bottomBox] = useElementSize<HTMLDivElement>();
  const [controlsRef, controlsBox] = useElementSize<HTMLDivElement>();
  // Between two columns, side rails may reach into the gap (gap-4, lg:gap-7) but keep clear of the columns' content.
  const lg = useMediaQuery('(min-width: 1024px)');
  const rows = [top && topBox.height, bottom && bottomBox.height, controls && controlsBox.height].filter(
    (h): h is number => typeof h === 'number',
  );
  const height = heightLeft(column.height, rows, ROW_GAP);
  // Only side rails may reach into the gaps; a board without rails needs its column as wide as it is tall.
  const overhang = rails && left && side ? (lg ? 20 : 10) : 0;
  const fit: RailFit | null = column.width > 0 && rails ? fitBoardWithRails(column.width, height, overhang) : null;
  const size = fit ? fit.size : column.width > 0 ? boardSizeFor(column.width, height, false) : 0;
  // Rows line up with the board and its side rails, but never get too narrow for a name and a clock.
  const across = fit ? Math.min(column.width, railsAcross(fit)) : size;
  const rowStyle = { maxWidth: size > 0 ? Math.max(across, ROW_MIN_WIDTH) : undefined };
  // With columns beside it, the board's column is only as wide as the tallest board (and rails) the height
  // allows, and the three columns center together: spare width goes outside them, not between board and columns.
  // The board's column takes its width first (side columns keep just their minimum until it is full), so a
  // short wide screen never trades board size for wider side columns.
  const center = (left || side) && column.height > 0 ? Math.max(ROW_MIN_WIDTH, heightBoundWidth(height, !!rails) - 2 * overhang) : null;
  const leftTrack = left ? { min: '13rem', max: '19rem' } : null;
  const sideTrack = side ? (left ? { min: '13rem', max: '19rem' } : { min: '14rem', max: '18.75rem' }) : null;
  const others = [leftTrack, sideTrack].filter((t) => t !== null);
  const gap = lg ? '1.75rem' : '1rem';
  const centerTrack = `min(${center}px, calc(100% - ${others.map((t) => t.min).join(' - ')} - ${others.length} * ${gap}))`;
  const tracks = center && [
    leftTrack && `minmax(${leftTrack.min},${leftTrack.max})`,
    centerTrack,
    sideTrack && `minmax(${sideTrack.min},${sideTrack.max})`,
  ];

  return (
    <div
      ref={frameRef}
      style={
        {
          '--frame-top': `${offsetTop}px`,
          ...(tracks ? { gridTemplateColumns: tracks.filter(Boolean).join(' ') } : {}),
        } as CSSProperties
      }
      className={cn(
        'grid h-[max(16rem,calc(100dvh-var(--frame-top)-var(--shell-bottom)))] grid-cols-1 justify-center gap-4 lg:gap-7',
        side && !left && 'grid-cols-[minmax(0,1fr)_minmax(14rem,18.75rem)]',
        left && !side && 'grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)]',
        left && side && 'grid-cols-[minmax(13rem,19rem)_minmax(0,1fr)_minmax(13rem,19rem)]',
        className,
      )}
    >
      {left && <aside className={cn(COLUMN, 'justify-center-safe')}>{left}</aside>}
      {/* One column (phones): the game starts right under the screen's title and any spare height goes below it,
          not into a gap above the first row. Beside columns it stays centered with them. */}
      <div
        ref={columnRef}
        className={cn('flex min-h-0 min-w-0 flex-col items-center gap-3', left || side ? 'justify-center' : 'justify-start')}
      >
        {top && (
          <div ref={topRef} className="w-full" style={rowStyle}>
            {top}
          </div>
        )}
        {size > 0 &&
          (fit && rails ? (
            <BoardTable board={board} rails={rails} fit={fit} />
          ) : (
            <div className="shrink-0" style={{ width: size, height: size }}>
              {board}
            </div>
          ))}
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
      {side && <aside className={COLUMN}>{side}</aside>}
    </div>
  );
}

/** How wide the board's column needs to be for the biggest board `height` allows, with its side rails if it has any. */
function heightBoundWidth(height: number, rails: boolean): number {
  if (!rails) return boardSizeFor(Number.MAX_SAFE_INTEGER, height, false);
  return railsAcross(fitBoardWithRails(Number.MAX_SAFE_INTEGER, height));
}

/**
 * The board with each side's captured pieces lying beside it, like on a table. Each rail starts in its
 * player's right-hand corner: the opponent's at the top left, the viewer's at the bottom right.
 */
function BoardTable({ board, rails, fit }: { board: ReactNode; rails: Rails; fit: RailFit }) {
  const { size, piece, pad, gap, axis } = fit;
  const rail = (tray: TrayView, near: boolean, style?: CSSProperties) => (
    <CaptureRail
      tray={tray}
      vertical={axis === 'side'}
      fromEnd={near}
      piece={piece}
      pad={pad}
      length={size}
      className={axis === 'side' ? 'absolute' : undefined}
      style={style}
    />
  );
  if (axis === 'end') {
    return (
      <div className="flex shrink-0 flex-col" style={{ width: size, gap }}>
        {rail(rails.top, false)}
        <div style={{ width: size, height: size }}>{board}</div>
        {rail(rails.bottom, true)}
      </div>
    );
  }
  const out = `calc(100% + ${gap}px)`;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {board}
      {rail(rails.top, false, { top: 0, right: out })}
      {rail(rails.bottom, true, { bottom: 0, left: out })}
    </div>
  );
}

function CompactFrame({ board, top, bottom, controls, rails, className }: GameFrameProps) {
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
        <WithLead tray={rails?.top}>{top}</WithLead>
        <WithLead tray={rails?.bottom}>{bottom}</WithLead>
        {controls && <div className="flex flex-wrap gap-1.5">{controls}</div>}
      </div>
    </div>
  );
}

/** Picture-in-picture keeps only a side's lead: a small "+3" chip beside its row. */
function WithLead({ tray, children }: { tray?: TrayView; children: ReactNode }) {
  if (!tray || tray.lead === 0 || !children) return children;
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">{children}</div>
      <LeadChip lead={tray.lead} />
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
    // Rows come and go further up too: the shell's note about a planned update sits above the whole screen.
    const rows = new MutationObserver(watchAbove);
    for (let parent = element.parentElement; parent; parent = parent.parentElement) rows.observe(parent, { childList: true });
    window.addEventListener('resize', measure);
    return () => {
      above.disconnect();
      rows.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [element]);
  return [setElement, top];
}
