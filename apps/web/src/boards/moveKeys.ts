import { useEffect, useRef } from 'react';

/** What was going on when a key was pressed, for deciding whether a board screen should act on it. */
export interface KeyContext {
  /** Focus is on a button, link or other control that reacts to Space/Enter itself. */
  interactive: boolean;
  /** Focus is in a text field. */
  typing: boolean;
  /** Ctrl, Alt or Meta is held. */
  modified: boolean;
  /** Something else already handled the event. */
  handled: boolean;
  /** Focus is in a dialog (a confirm, a drawer): the game behind it stays put. */
  dialog: boolean;
}

const INTERACTIVE =
  'button, a[href], input, textarea, select, summary, [contenteditable="true"], [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"]';

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

export function keyContext(e: KeyboardEvent): KeyContext {
  return {
    interactive: e.target instanceof Element && e.target.closest(INTERACTIVE) !== null,
    typing: e.isComposing || isTyping(e.target),
    modified: e.altKey || e.ctrlKey || e.metaKey,
    handled: e.defaultPrevented,
    dialog: e.target instanceof Element && e.target.closest('[role="dialog"], [role="alertdialog"]') !== null,
  };
}

/** Where a key moves a move cursor (-1 = start position): arrows step, Up/Home to the start, Down/End to the newest move. */
export function stepForKey(key: string, current: number, last: number): number | null {
  switch (key) {
    case 'ArrowLeft':
      return Math.max(-1, current - 1);
    case 'ArrowRight':
      return Math.min(last, current + 1);
    case 'ArrowUp':
    case 'Home':
      return -1;
    case 'ArrowDown':
    case 'End':
      return last;
    default:
      return null;
  }
}

/**
 * The move a key press should show, or null to leave the event alone: not a move key, typing, a
 * shortcut with Ctrl/Alt/Cmd (Cmd+Left is the browser's Back), handled already (the promotion picker's
 * arrows), from inside a dialog, or already there, so a press at either end still scrolls the page.
 */
export function moveKeyTarget(key: string, current: number, last: number, ctx: KeyContext): number | null {
  if (ctx.handled || ctx.modified || ctx.typing || ctx.dialog) return null;
  const next = stepForKey(key, current, last);
  return next === null || next === current ? null : next;
}

/**
 * Arrow keys, Home and End step through a game's moves: `current` is the shown move (-1 = start
 * position), `last` the newest, and `go` shows another.
 */
export function useMoveKeys(current: number, last: number, go: (index: number) => void, enabled = true): void {
  // Read through a ref so the listener isn't torn down and re-added on every render.
  const state = useRef({ current, last, go });
  state.current = { current, last, go };
  useEffect(() => {
    if (!enabled) return;
    function onKey(e: KeyboardEvent) {
      const s = state.current;
      const next = moveKeyTarget(e.key, s.current, s.last, keyContext(e));
      if (next === null) return;
      e.preventDefault();
      s.go(next);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
