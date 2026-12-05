import { Trans, useLingui } from '@lingui/react/macro';
import { useEffect, useRef } from 'react';
import type { FrameMoves } from '../modes/types';

/** One-line, sideways-scrolling move list for phones: "1. e4 e5 2. Nf3 …", current move highlighted. */
export function MoveStrip({ sans, current, onSelect, blackFirst = false, firstMoveNumber = 1 }: FrameMoves) {
  const { t } = useLingui();
  const listRef = useRef<HTMLOListElement>(null);

  // Scroll only the strip sideways: scrollIntoView would also scroll the page.
  useEffect(() => {
    const list = listRef.current;
    const move = list?.querySelector<HTMLElement>(`[data-index="${current}"]`);
    if (!list) return;
    if (!move) {
      list.scrollLeft = current < 0 ? 0 : list.scrollWidth;
      return;
    }
    const listBox = list.getBoundingClientRect();
    const moveBox = move.getBoundingClientRect();
    if (moveBox.left < listBox.left) list.scrollLeft += moveBox.left - listBox.left - 8;
    else if (moveBox.right > listBox.right) list.scrollLeft += moveBox.right - listBox.right + 8;
  }, [current]);

  if (sans.length === 0) {
    return (
      <p className="flex h-7 items-center justify-center text-sm font-semibold text-muted-foreground">
        <Trans>No moves yet</Trans>
      </p>
    );
  }

  return (
    <ol
      ref={listRef}
      aria-label={t`Moves`}
      className="flex h-7 items-center gap-0.5 overflow-x-auto rounded-xl bg-surface-2/60 px-1 text-sm tabular-nums [scrollbar-width:none]"
    >
      {sans.map((san, i) => {
        // Ply i is White's when (i + offset) is even.
        const white = (i + (blackFirst ? 1 : 0)) % 2 === 0;
        const number = firstMoveNumber + Math.floor((i + (blackFirst ? 1 : 0)) / 2);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a ply number is the move's identity; moves are only ever appended.
          <li key={i} className="flex shrink-0 items-center">
            {(white || i === 0) && (
              <span className="pr-0.5 pl-1.5 font-display text-xs text-muted-foreground">
                {number}.{white ? '' : '..'}
              </span>
            )}
            <button
              type="button"
              data-index={i}
              aria-current={i === current}
              disabled={!onSelect}
              onClick={() => onSelect?.(i)}
              className="rounded-md px-1.5 py-0.5 font-semibold outline-none enabled:hover:bg-surface-3 focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:bg-accent aria-[current=true]:text-accent-foreground"
            >
              {san}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
