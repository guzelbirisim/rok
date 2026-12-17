import { useLingui } from '@lingui/react/macro';
import { Repeat2 } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Button } from '@/ui/button';
import { Tip } from '@/ui/tooltip';

/** A local view preference, relative to the player's usual seat. Never changes who can move. */
export const BoardFlipContext = createContext(false);

export function useBoardFlipped() {
  return useContext(BoardFlipContext);
}

export function useLocalFlip(enabled = true) {
  const [flipped, setFlipped] = useState(false);
  const flip = useCallback(() => setFlipped((value) => !value), []);
  useEffect(() => {
    if (!enabled) return;
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'f' || e.defaultPrevented || e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input, textarea, select, [role="textbox"]')))
        return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      e.preventDefault();
      flip();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, flip]);
  return { flipped, flip };
}

export function FlipBoardButton({ flipped, flip, className }: { flipped: boolean; flip: () => void; className?: string }) {
  const { t } = useLingui();
  return (
    <Tip label={t`Flip board (F)`}>
      <Button
        variant="quiet"
        size="icon-sm"
        data-board-flip=""
        aria-label={t`Flip board`}
        aria-pressed={flipped}
        aria-keyshortcuts="F"
        className={className}
        onClick={flip}
      >
        <Repeat2 />
      </Button>
    </Tip>
  );
}
