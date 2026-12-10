import { useSyncExternalStore } from 'react';

/** `document.permissionsPolicy` (current Chrome) or its older name `featurePolicy`; Firefox and Safari have neither. */
interface PolicyDocument {
  permissionsPolicy?: { allowsFeature(feature: string): boolean };
  featurePolicy?: { allowsFeature(feature: string): boolean };
}

let policyCache: boolean | null | undefined;
let fallbackFailed = false;
const listeners = new Set<() => void>();

/**
 * Whether this frame may write the clipboard with the async API: false in an iframe whose parent didn't
 * allow `clipboard-write`, null when the browser can't tell.
 */
function policyAllowsWrite(): boolean | null {
  if (policyCache === undefined) {
    const doc = document as Document & PolicyDocument;
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    try {
      policyCache = policy ? policy.allowsFeature('clipboard-write') : null;
    } catch {
      policyCache = null;
    }
  }
  return policyCache;
}

/** The old way: select a hidden textarea and `execCommand('copy')`. Only works inside the click that asked for it. */
function execCopy(text: string): boolean {
  const focused = document.activeElement as HTMLElement | null;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
  // A modal dialog traps focus: a textarea outside it would lose the selection before the copy.
  (focused?.closest('[role="dialog"]') ?? document.body).append(area);
  area.select();
  area.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  focused?.focus({ preventScroll: true });
  return copied;
}

/**
 * Copies `text` and says whether it really did. Call it straight from the click handler: the fallback
 * runs before anything is awaited when the async API is known to be blocked, so it keeps the click's
 * user activation.
 */
export async function copyText(text: string): Promise<boolean> {
  const policy = policyAllowsWrite();
  if (policy !== false && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Blocked or not focused: the old way may still work.
    }
  }
  if (execCopy(text)) return true;
  if (!fallbackFailed) {
    fallbackFailed = true;
    for (const listener of listeners) listener();
  }
  return false;
}

/** False once copying is known not to work here: the policy forbids it and the fallback failed too. */
export function canCopy(): boolean {
  return !(fallbackFailed && policyAllowsWrite() === false);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `canCopy()` that re-renders when it changes: hide copy buttons with it, and keep their text selectable instead. */
export function useCanCopy(): boolean {
  return useSyncExternalStore(subscribe, canCopy);
}
