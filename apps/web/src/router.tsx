import { createBrowserHistory, createMemoryHistory, createRouter } from '@tanstack/react-router';
import { NotFound } from '@/app/shell/NotFound';
import { RouteError } from '@/app/shell/RouteError';
import { isDiscord, launchPath, onLaunchPath } from '@/lib/discord';
import { markPlayNowLaunch, track } from '@/lib/telemetry';
import { queryClient, trpc } from '@/lib/trpc';
import { routeTree } from './routeTree.gen';

export interface RouterContext {
  queryClient: typeof queryClient;
  trpc: typeof trpc;
}

// Discord's iframe URL carries the launch parameters (frame_id, instance_id, ...) that a reload
// needs, so in-app navigation stays in memory there. Share links open at their custom_id path.
const history = isDiscord ? createMemoryHistory({ initialEntries: [launchPath ?? '/'] }) : createBrowserHistory();

export const router = createRouter({
  routeTree,
  history,
  context: { queryClient, trpc },
  defaultPreload: 'intent',
  // Loaders read through TanStack Query, which has its own cache.
  defaultPreloadStaleTime: 0,
  defaultErrorComponent: RouteError,
  defaultNotFoundComponent: NotFound,
  scrollRestoration: true,
});

// A Play now! button in a Discord message: open where it pointed once the Activity has signed in.
onLaunchPath((path) => {
  markPlayNowLaunch();
  if (path.startsWith('/daily')) track('quest_play_now', {});
  router.history.push(path);
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
  interface StaticDataRouteOption {
    /** Reachable while signed out (otherwise the shell shows a sign-in screen). */
    public?: boolean;
    /** Renders its own picture-in-picture layout; otherwise the shell shows a compact summary there. */
    compact?: boolean;
    /** A game screen: phones hide the bottom tab bar there. */
    game?: boolean;
  }
}
