import { useEffect, useState } from 'react';
import { replayKeyAction } from './replay';

const PLAY_STEP_MS = 900;

export interface ReplayCursor {
  /** Index of the shown move; -1 = start position. */
  index: number;
  last: number;
  playing: boolean;
  go(index: number): void;
  togglePlay(): void;
}

const INTERACTIVE =
  'button, a[href], input, textarea, select, summary, [contenteditable="true"], [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"]';

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

/**
 * Which move a replay shows, with autoplay and keyboard control
 * (arrows, Home/End, space to play, F to flip via `onFlip`).
 */
export function useReplayCursor(moveCount: number, onFlip: () => void): ReplayCursor {
  const last = moveCount - 1;
  const [index, setIndex] = useState(last);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (index >= last) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setIndex((i) => Math.min(last, i + 1)), PLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, index, last]);

  function go(i: number) {
    setPlaying(false);
    setIndex(Math.max(-1, Math.min(last, i)));
  }

  function togglePlay() {
    // Playing from the final position starts over.
    if (!playing && index >= last) setIndex(-1);
    setPlaying(!playing);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const action = replayKeyAction(e.key, index, last, {
        interactive: e.target instanceof Element && e.target.closest(INTERACTIVE) !== null,
        typing: isTyping(e.target),
        modified: e.altKey || e.ctrlKey || e.metaKey,
        handled: e.defaultPrevented,
      });
      if (!action) return;
      e.preventDefault();
      if (action.kind === 'toggle') togglePlay();
      else if (action.kind === 'flip') onFlip();
      else go(action.index);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return { index, last, playing, go, togglePlay };
}
