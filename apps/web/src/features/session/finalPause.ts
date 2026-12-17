import { createContext, useEffect, useState } from 'react';
import { FINAL_PAUSE_MS } from './finalPosition';

/**
 * Calls `onDone` once, after `ms` or at the first tap, click or key press on `target`, whichever comes
 * first. Returns a cancel that drops the timer and the listeners without calling it.
 */
export function waitOrSkip(target: EventTarget, ms: number, onDone: () => void): () => void {
  const listeners = new AbortController();
  const stop = () => {
    clearTimeout(timer);
    listeners.abort();
  };
  const finish = () => {
    stop();
    onDone();
  };
  const timer = setTimeout(finish, ms);
  // Inspecting the other side of the final position shouldn't dismiss it.
  function skip(event: Event) {
    if ('key' in event && (event.key === 'f' || event.key === 'F')) return;
    if (typeof Element !== 'undefined' && event.target instanceof Element && event.target.closest('[data-board-flip]')) return;
    finish();
  }
  const options = { capture: true, signal: listeners.signal };
  target.addEventListener('pointerdown', skip, options);
  target.addEventListener('keydown', skip, options);
  return stop;
}

/**
 * The pause on the final position: true while `pause` holds (a game ended by a board move while this
 * screen watched) until FINAL_PAUSE_MS pass or anyone taps or presses a key. `key` names the game, so a
 * rematch opened in the same screen pauses again.
 */
export function useFinalPause(key: string, pause: boolean): { pausing: boolean; skip: () => void } {
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const pausing = pause && doneFor !== key;
  useEffect(() => {
    if (!pausing) return;
    return waitOrSkip(window, FINAL_PAUSE_MS, () => setDoneFor(key));
  }, [pausing, key]);
  return { pausing, skip: () => setDoneFor(key) };
}

/** True while the screen holds the final position; boards show their middle-of-the-board badge only then. */
export const FinalPauseContext = createContext(false);
