import { useEffect, useState } from 'react';
import { type ReplaySpeed, replayKeyAction, stepSpeed } from './replay';

/** One move per this long at 1x. */
const PLAY_STEP_MS = 900;

export interface ReplayCursor {
  /** Index of the shown move; -1 = start position. */
  index: number;
  last: number;
  playing: boolean;
  /** Autoplay speed: 0.5, 1, 2 or 4 moves per 0.9 s. */
  speed: ReplaySpeed;
  go(index: number): void;
  togglePlay(): void;
  setSpeed(speed: ReplaySpeed): void;
}

const INTERACTIVE =
  'button, a[href], input, textarea, select, summary, [contenteditable="true"], [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"]';

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

/**
 * Which move a replay shows, with autoplay at a chosen speed and keyboard control
 * (arrows, Home/End, space to play, F to flip via `onFlip`). Every mode's replay uses it.
 */
export function useReplayCursor(moveCount: number, onFlip?: () => void): ReplayCursor {
  const last = moveCount - 1;
  const [index, setIndex] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);

  useEffect(() => {
    if (!playing) return;
    if (index >= last) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setIndex((i) => Math.min(last, i + 1)), PLAY_STEP_MS / speed);
    return () => clearTimeout(timer);
  }, [playing, index, last, speed]);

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
      if (!action || (action.kind === 'flip' && !onFlip)) return;
      e.preventDefault();
      if (action.kind === 'toggle') togglePlay();
      else if (action.kind === 'flip') onFlip?.();
      else if (action.kind === 'speed') setSpeed(stepSpeed(speed, action.step));
      else go(action.index);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return { index, last, playing, speed, go, togglePlay, setSpeed };
}
