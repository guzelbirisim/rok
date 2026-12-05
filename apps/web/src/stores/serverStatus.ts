import type { ServerEvent, ServerInfo } from '@rok/shared';
import { create } from 'zustand';
import { isOtherBuild } from '@/lib/buildInfo';
import { reloadForNewBuild } from '@/lib/staleChunks';
import { safeStorage } from '@/lib/storage';

/**
 * How long "Rok is updating" holds after the server said so. A deploy takes seconds; one still down after this
 * went wrong, so the game's usual "Reconnecting" (with its Try now) takes over.
 */
const UPDATING_MAX_MS = 2 * 60_000;
const DISMISSED_KEY = 'rok.drainDismissed';

const session = safeStorage(() => window.sessionStorage);

interface ServerStatus {
  /** Rok is restarting for an update: calm overlay, clocks held still. Ends when it answers again. */
  updating: boolean;
  /** An update is planned: games in progress go on, new ones wait until it's done. */
  draining: ServerInfo['draining'];
  /** The drain banner the player closed in this tab (its `until`), so it stays closed for that update. */
  dismissed: string | null;
}

/** What the server says about itself (`server.watch`), for the update overlay and the drain banner. */
export const useServerStatus = create<ServerStatus>()(() => ({
  updating: false,
  draining: null,
  dismissed: session.get(DISMISSED_KEY),
}));

let updatingTimer: ReturnType<typeof setTimeout> | undefined;

function setUpdating(updating: boolean): void {
  clearTimeout(updatingTimer);
  if (updating) updatingTimer = setTimeout(() => useServerStatus.setState({ updating: false }), UPDATING_MAX_MS);
  useServerStatus.setState({ updating });
}

/**
 * One event from `server.watch`. A hello from a different build means this page's code is out of date: it reloads
 * at once while the overlay is up (the loop guard of the stale-chunk reload stops a reload loop), so an old page
 * never talks to a new server. The URL, or inside Discord the remembered route, brings the player back to their game.
 */
export function applyServerEvent(event: ServerEvent): void {
  switch (event.type) {
    case 'server.updating':
      setUpdating(true);
      return;
    case 'server.drain':
      useServerStatus.setState({ draining: event.draining });
      return;
    case 'server.hello':
      useServerStatus.setState({ draining: event.server.draining });
      setUpdating(isOtherBuild(event.server.version) && reloadForNewBuild());
      return;
  }
}

/** The player closed the drain banner: it stays closed in this tab until another update is planned. */
export function dismissDrainBanner(): void {
  const until = useServerStatus.getState().draining?.until ?? null;
  if (until) session.set(DISMISSED_KEY, until);
  useServerStatus.setState({ dismissed: until });
}

/** The server turned down a new game because an update is coming: bring the banner back so the reason stays visible. */
export function showDrainBannerAgain(): void {
  session.remove(DISMISSED_KEY);
  useServerStatus.setState({ dismissed: null });
}

/** The drain banner to show, if any. */
export function useDrainBanner(): boolean {
  return useServerStatus((s) => s.draining !== null && s.draining.until !== s.dismissed);
}
