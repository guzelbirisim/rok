import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface ShellFrameProps {
  /** Picture-in-picture: no chrome, the page fills the window. */
  compact: boolean;
  /** A game screen: phones drop both bars and the page gets more width. */
  inGame: boolean;
  /** The route's page, or the sign-in card. */
  page: ReactNode;
  /** Shown in picture-in-picture instead of a page that has no compact view; the page stays mounted, hidden. */
  summary: ReactNode;
  /** Full layout only. */
  topBar: ReactNode;
  banner: ReactNode;
  bottomTabs: ReactNode;
  note: ReactNode;
  /** Every layout. */
  overlay: ReactNode;
}

/**
 * The app frame for both layouts. The page keeps the same place in the tree in each, so switching between the full
 * view and picture-in-picture never remounts it: a half-started quest, a lobby's setup or a pending request survive.
 */
export function ShellFrame({ compact, inGame, page, summary, topBar, banner, bottomTabs, note, overlay }: ShellFrameProps) {
  const hidePage = compact && summary != null;
  return (
    // Game screens on phones drop both bars (the game's own header is the first row), so --shell-top is 0 and only a small
    // margin stays under the page (GameFrame and SessionScreen read both). Wide game screens get more width for the side columns.
    <div
      className={cn(
        !compact && 'flex min-h-dvh flex-col',
        !compact && inGame && 'max-md:[--shell-bottom:calc(1rem+env(safe-area-inset-bottom))] max-md:[--shell-top:0px]',
      )}
    >
      {!compact && <div className={cn('contents', inGame && 'max-md:hidden')}>{topBar}</div>}
      <main
        hidden={hidePage}
        className={
          compact
            ? 'h-dvh overflow-hidden'
            : cn('mx-auto w-full max-w-5xl flex-1 px-4 pt-2 pb-(--shell-bottom)', inGame && 'max-w-none md:px-7')
        }
      >
        {!compact && banner}
        {page}
      </main>
      {hidePage && summary}
      {!compact && !inGame && bottomTabs}
      {!compact && note}
      {overlay}
    </div>
  );
}
