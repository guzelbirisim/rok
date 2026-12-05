import { useLayoutEffect, useRef, useState } from 'react';
import { useGameScreenActive } from '@/app/shell/chrome';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useIsCompact } from '@/stores/layout';
import { growReserve, type ReserveFit, storedReserve } from './logic';

const WIDE = 150;
const PIP = 16;
/** Never shrink the board below about this many px. */
const MIN_BOARD = 140;

/**
 * Board8 `reserve` for exercise screens. Wide screens keep the panel beside the board; picture-in-picture
 * needs almost nothing. On phones the panel stacks under the board, so after each render the board shrinks
 * by whatever still overflows the window, until the question and answers fit (see `growReserve`).
 * `screen` changes (a new question, or an answered one) start over from the board's full size, and so does
 * the phone tab bar hiding (see `storedReserve`). Call it in the component that renders the board: it
 * measures the screen's one Board8.
 */
export function useBoardReserve(screen?: unknown): number {
  const compact = useIsCompact();
  const phone = useMediaQuery('(max-width: 1023px)');
  const chromeHidden = useGameScreenActive();
  const [fit, setFit] = useState<ReserveFit>({ screen, chromeHidden, reserve: WIDE });
  const same = fit.screen === screen && fit.chromeHidden === chromeHidden;
  const reserve = storedReserve(fit, screen, chromeHidden, WIDE);
  // The overflow the previous render's grow tried to remove; null after any other render.
  const tried = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (compact || !phone) return;
    const viewport = window.innerHeight;
    const overflow = document.documentElement.scrollHeight - viewport;
    const next = growReserve(reserve, {
      overflow,
      viewport,
      board: document.querySelector('.board-fit')?.getBoundingClientRect().width,
      tried: same ? tried.current : null,
      minBoard: MIN_BOARD,
    });
    tried.current = next === reserve ? null : overflow;
    if (next !== reserve || !same) setFit({ screen, chromeHidden, reserve: next });
  });

  if (compact) return PIP;
  return phone ? reserve : WIDE;
}
