import { retryDelayMs } from './retry';
import { safeStorage } from './storage';

/*
 * After a deploy the server has only the new build, so a page still running the old one can't load code it hadn't
 * loaded yet (a screen, a sheet, a celebration). Reloading picks up the new build, once the server answers again.
 */

const RELOADED_AT_KEY = 'rok.staleChunkReloadAt';
/** A chunk that fails again this soon after a reload is really missing: show the error rather than reload in a loop. */
const LOOP_GUARD_MS = 60_000;
/** A failed dynamic import in Chromium, Firefox and Safari, and Vite's failed CSS preload. */
const CHUNK_ERROR =
  /^(Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS)/;

const session = safeStorage(() => window.sessionStorage);
let reloading = false;

/** An error from loading a code chunk of this page's build. */
export function isStaleChunkError(error: unknown): boolean {
  return error instanceof Error && CHUNK_ERROR.test(error.message);
}

/** The loop guard: reload unless the last reload for a missing chunk was under a minute ago. */
export function mayReloadForStaleChunk(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || Math.abs(now - lastReloadAt) > LOOP_GUARD_MS;
}

function lastReloadAt(): number | null {
  const at = Number(session.get(RELOADED_AT_KEY));
  return at > 0 ? at : null;
}

/**
 * Reloads into the current build once the server answers. False when the loop guard says no, or when this
 * browser can't remember the reload (blocked storage) and so couldn't stop a loop: the caller shows the error.
 */
export function reloadForStaleChunk(): boolean {
  if (reloading) return true;
  if (!mayReloadForStaleChunk(lastReloadAt(), Date.now()) || !session.set(RELOADED_AT_KEY, String(Date.now()))) return false;
  reloading = true;
  void untilServerAnswers().then(() => {
    // The guard counts from the reload itself, however long the server took.
    session.set(RELOADED_AT_KEY, String(Date.now()));
    // A reload keeps the whole URL, including the launch parameters Discord's iframe needs.
    location.reload();
  });
  return true;
}

async function untilServerAnswers(): Promise<void> {
  for (let failures = 1; ; failures++) {
    try {
      if ((await fetch('/api/health', { cache: 'no-store' })).ok) return;
    } catch {
      // Still down: try again below.
    }
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, retryDelayMs(failures));
    await promise;
  }
}

/**
 * Vite reports every failed chunk load of a built page (screens, lazy parts, CSS) here, also ones no error screen
 * sees. Route screens would otherwise reload at once on their own (TanStack Router's `tanstack_router_reload:`
 * key), even while the server is still down; marking the error as already handled leaves that to us.
 */
export function watchStaleChunks(): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (!reloadForStaleChunk()) return;
    if (event.payload instanceof Error) session.set(`tanstack_router_reload:${event.payload.message}`, '1');
  });
}
