// Part of the lazy telemetry runtime: everything that watches the page. App modules come in through
// `WatcherDeps`, so this chunk imports nothing from the shell and can't reshuffle its chunks.
import { bucket, CLS_EDGES, COUNT_EDGES, MS_EDGES, SECONDS_EDGES, type TelemetryLayout } from '@rok/shared';
import type { AnyRouter } from '@tanstack/react-router';
import type { SocketEvent } from '@/lib/trpc';
import type { LayoutMode } from '@/stores/layout';
import type { Track } from './client';
import { describeError } from './errors';

export type ErrorKind = 'error' | 'rejection' | 'boundary';

export interface WatcherDeps {
  router: AnyRouter;
  track: Track;
  /** The usage data setting. */
  enabled(): boolean;
  /** Inside Discord, where the layout can change. */
  discord: boolean;
  layout(): LayoutMode;
  onLayoutChange(listener: (mode: LayoutMode) => void): unknown;
  onSocketEvent(listener: (event: SocketEvent) => void): unknown;
}

const MINUTE = 60_000;
/** Launch timings wait this long for the first room snapshot before going out without it. */
const LAUNCH_WAIT_MS = 15_000;
/** The same crash is reported this often per launch, so a render loop can't flood the queue. */
const MAX_SAME_ERROR = 3;

/** The route id of the current screen: `/learn/school/$unit/$lesson`, never the values. */
export function currentRouteId(router: AnyRouter): string {
  const path = router.state.matches.at(-1)?.fullPath;
  return typeof path === 'string' && path.startsWith('/') ? path : '/';
}

/** A milestone of this launch, as ms since navigation start (`performance.mark` in the code that reaches it). */
function markTime(name: string): number | undefined {
  return performance.getEntriesByName(name, 'mark')[0]?.startTime;
}

const ms = (value: number | undefined) => (value === undefined ? undefined : bucket(value, MS_EDGES));

/** Starts every watcher; returns the crash reporter. */
export function startWatchers({
  router,
  track,
  enabled,
  discord,
  layout: currentLayout,
  onLayoutChange,
  onSocketEvent,
}: WatcherDeps): (error: unknown, kind: ErrorKind) => void {
  // Screens: the route id on every path change.
  track('screen_view', { route: currentRouteId(router) });
  router.subscribe('onResolved', (e) => {
    if (e.pathChanged) track('screen_view', { route: currentRouteId(router) });
  });

  // Visibility: how long the app was seen, then how long it was away.
  let since = performance.now();
  document.addEventListener('visibilitychange', () => {
    const now = performance.now();
    const duration = bucket((now - since) / 1000, SECONDS_EDGES);
    since = now;
    if (document.visibilityState === 'hidden') {
      sendLaunch();
      track('app_hidden', { duration });
    } else track('app_visible', { duration });
  });

  // Discord's layout (focused, picture-in-picture, grid). The website always reports `web`.
  if (discord) {
    let layout: TelemetryLayout = currentLayout();
    onLayoutChange((next) => {
      track('layout_change', { from: layout });
      layout = next;
    });
  }

  document.addEventListener('fullscreenchange', () => track('fullscreen', { on: document.fullscreenElement !== null }));

  // The realtime socket: opens, closes with their code, and how many closes in a row came before.
  let attempt = 0;
  onSocketEvent((event) => {
    if (event.state === 'open') {
      track('ws_state', { state: 'open', attempt: bucket(attempt, COUNT_EDGES) });
      attempt = 0;
      return;
    }
    const code = event.code !== undefined && event.code >= 1000 && event.code <= 4999 ? event.code : undefined;
    track('ws_state', { state: 'close', code, attempt: bucket(attempt, COUNT_EDGES) });
    attempt++;
  });

  // Once a minute: the round trip to the server, and how many long tasks blocked the page.
  let longTasks = 0;
  if (PerformanceObserver.supportedEntryTypes?.includes('longtask'))
    new PerformanceObserver((list) => {
      longTasks += list.getEntries().length;
    }).observe({ type: 'longtask' });
  setInterval(() => {
    if (longTasks > 0) track('long_tasks', { count: bucket(longTasks, COUNT_EDGES) });
    longTasks = 0;
    // Only the RTT sample makes a request of its own; it stops with the setting.
    if (enabled() && document.visibilityState === 'visible' && navigator.onLine) void sampleRtt(track);
  }, MINUTE);

  // Launch timings: out once the first room snapshot is in, the page hides, or after 15 s.
  let lcp: number | undefined;
  if (PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint'))
    new PerformanceObserver((list) => {
      lcp = list.getEntries().at(-1)?.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  let launched = false;
  function sendLaunch(): void {
    if (launched) return;
    launched = true;
    const paint = performance.getEntriesByName('first-paint')[0] ?? performance.getEntriesByName('first-contentful-paint')[0];
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    track('app_launch', {
      firstPaint: ms(paint?.startTime),
      lcp: ms(lcp),
      ttfb: ms(nav?.responseStart),
      sdkReady: ms(markTime('rok:sdk-ready')),
      auth: ms(markTime('rok:auth')),
      firstSnapshot: ms(markTime('rok:snapshot')),
    });
  }
  if (markTime('rok:snapshot') !== undefined) setTimeout(sendLaunch, 0);
  else {
    const timer = setTimeout(sendLaunch, LAUNCH_WAIT_MS);
    if (PerformanceObserver.supportedEntryTypes?.includes('mark')) {
      const marks = new PerformanceObserver((list) => {
        if (!list.getEntriesByName('rok:snapshot').length) return;
        marks.disconnect();
        clearTimeout(timer);
        // Let LCP settle for a moment after the room appears.
        setTimeout(sendLaunch, 1_000);
      });
      marks.observe({ type: 'mark' });
    }
  }

  // Web Vitals, bucketed; the library reports each metric when it's final (often as the page hides).
  void import('web-vitals').then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
    const report = ({
      name,
      value,
      rating,
    }: {
      name: 'CLS' | 'FCP' | 'INP' | 'LCP' | 'TTFB';
      value: number;
      rating: 'good' | 'needs-improvement' | 'poor';
    }) => track('vital', { metric: name, value: name === 'CLS' ? bucket(value, CLS_EDGES) : bucket(value, MS_EDGES), rating });
    onCLS(report);
    onFCP(report);
    onINP(report);
    onLCP(report);
    onTTFB(report);
  });

  const seen = new Map<string, number>();
  return (error, kind) => {
    const described = describeError(error);
    const times = seen.get(described.stackHash) ?? 0;
    if (times >= MAX_SAME_ERROR) return;
    seen.set(described.stackHash, times + 1);
    track('client_error', { kind, ...described, route: currentRouteId(router) });
  };
}

/** Times a tiny request to the health check (no database, no engine behind it). */
async function sampleRtt(track: Track): Promise<void> {
  const start = performance.now();
  try {
    const res = await fetch('/api/health', { cache: 'no-store', credentials: 'omit' });
    if (res.ok) track('rtt_sample', { rtt: bucket(performance.now() - start, MS_EDGES) });
  } catch {
    // Offline or the server is restarting: no sample this minute.
  }
}
