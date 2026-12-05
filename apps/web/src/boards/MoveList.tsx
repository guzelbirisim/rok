import { Trans } from '@lingui/react/macro';
import { type ReactNode, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

export interface MoveListProps {
  sans: readonly string[];
  /** Index of the highlighted move; -1 = starting position. */
  current: number;
  onSelect?: (index: number) => void;
  /** True when the first move is Black's (games from a custom FEN). */
  blackFirst?: boolean;
  /** Full-move number of the first move. */
  firstMoveNumber?: number;
  className?: string;
  /** Something to show before a move's SAN, e.g. a review badge; null for nothing. */
  annotation?: (index: number) => ReactNode;
}

interface Row {
  number: number;
  white: number | null;
  black: number | null;
}

/** Pairs SAN indexes into numbered rows ("1. e4 e5"); a Black-first game starts with an empty White cell. */
function toRows(count: number, blackFirst: boolean, firstMoveNumber: number): Row[] {
  const rows: Row[] = [];
  for (let i = blackFirst ? -1 : 0; i < count; i += 2) {
    rows.push({ number: firstMoveNumber + rows.length, white: i >= 0 ? i : null, black: i + 1 < count ? i + 1 : null });
  }
  return rows;
}

/** How close to the bottom (px) still counts as "at the newest move". */
const BOTTOM_SLACK = 24;

/**
 * Two-column move list that keeps the current move scrolled into view. While the newest move is the
 * current one it follows the game like a chat: each new move (and any change of the list's height)
 * keeps the bottom in view, unless the reader scrolled up to earlier moves; scrolling back down resumes it.
 */
export function MoveList({ sans, current, onSelect, blackFirst = false, firstMoveNumber = 1, className, annotation }: MoveListProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const following = useRef(true);
  const shownCount = useRef(sans.length);
  const live = current === sans.length - 1;
  const liveRef = useRef(live);
  liveRef.current = live;

  // Scroll only the list itself: scrollIntoView would also scroll the page and push the board away on phones.
  useEffect(() => {
    const list = listRef.current;
    const grew = sans.length !== shownCount.current;
    shownCount.current = sans.length;
    if (!list) return;
    if (live && (following.current || !grew)) {
      list.scrollTop = list.scrollHeight;
      following.current = true;
      return;
    }
    // A move that arrived while the reader looks at earlier ones leaves them where they are.
    if (grew) return;
    const move = list.querySelector(`[data-index="${current}"]`);
    if (!move) return;
    const listBox = list.getBoundingClientRect();
    const moveBox = move.getBoundingClientRect();
    if (moveBox.top < listBox.top) list.scrollTop += moveBox.top - listBox.top;
    else if (moveBox.bottom > listBox.bottom) list.scrollTop += moveBox.bottom - listBox.bottom;
  }, [current, sans.length, live]);

  // The frame sizes the list after it mounts (and again on resizes): stay on the newest move through that.
  const empty = sans.length === 0;
  useEffect(() => {
    const list = listRef.current;
    if (!list || empty) return;
    const onScroll = () => {
      following.current = list.scrollHeight - list.scrollTop - list.clientHeight <= BOTTOM_SLACK;
    };
    const observer = new ResizeObserver(() => {
      if (following.current && liveRef.current) list.scrollTop = list.scrollHeight;
    });
    observer.observe(list);
    list.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', onScroll);
    };
  }, [empty]);

  if (sans.length === 0)
    return (
      <p className={cn('p-3 text-center text-muted-foreground', className)}>
        <Trans>No moves yet</Trans>
      </p>
    );

  const cell = (index: number | null) =>
    index === null ? (
      <span className="px-2 text-muted-foreground">…</span>
    ) : (
      <button
        type="button"
        data-index={index}
        aria-current={index === current}
        disabled={!onSelect}
        onClick={() => onSelect?.(index)}
        className="flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-left font-semibold outline-none transition-colors enabled:hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:bg-accent aria-[current=true]:text-accent-foreground"
      >
        {annotation?.(index)}
        <span className="truncate">{sans[index]}</span>
      </button>
    );

  return (
    <ol ref={listRef} className={cn('flex flex-col overflow-y-auto p-1 tabular-nums', className)}>
      {toRows(sans.length, blackFirst, firstMoveNumber).map((r) => (
        <li key={r.number} className="grid grid-cols-[2.6em_1fr_1fr] items-center rounded-lg odd:bg-white/3">
          <span className="pl-2 font-display text-sm text-muted-foreground">{r.number}.</span>
          {cell(r.white)}
          {cell(r.black)}
        </li>
      ))}
    </ol>
  );
}
