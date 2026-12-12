// The telemetry runtime, loaded after the first paint (see ./index). App modules come in through
// `RuntimeDeps`, so this chunk imports nothing from the shell and can't reshuffle its chunks.

import type { DiscordSDK } from '@discord/embedded-app-sdk';
import type { TelemetryLaunch, TelemetryPlatform } from '@rok/shared';
import type { AnyRouter } from '@tanstack/react-router';
import type { SocketEvent } from '@/lib/trpc';
import type { LayoutMode } from '@/stores/layout';
import { buildEnvelope, createTelemetry, type Moment, type Track } from './client';
import { browserFamily, randomSessionId } from './helpers';
import { type ErrorKind, startWatchers } from './watchers';

export interface RuntimeDeps {
  router: AnyRouter;
  enabled(): boolean;
  /** Called when the setting changes; returns the unsubscribe. */
  onEnabledChange(listener: (on: boolean) => void): unknown;
  discord: boolean;
  /** The custom_id path Discord launched with, if any. */
  launchPath: string | null;
  /** A Play now! button opened this launch (known only after sign-in). */
  playNow(): boolean;
  loadDiscordSdk(): Promise<DiscordSDK>;
  moment(): Moment;
  layout(): LayoutMode;
  onLayoutChange(listener: (mode: LayoutMode) => void): unknown;
  onSocketEvent(listener: (event: SocketEvent) => void): unknown;
}

const ENDPOINT = '/api/telemetry';

export interface Runtime {
  track: Track;
  reportError(error: unknown, kind: ErrorKind): void;
}

export function startRuntime(deps: RuntimeDeps): Runtime {
  const sid = randomSessionId();
  const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // A website visit that starts deep inside the app from another site is a shared link; a Discord
  // launch with a custom_id path is one too. Only the kind is kept, never the path.
  const link = deps.launchPath !== null || (!deps.discord && location.pathname !== '/' && !document.referrer.startsWith(location.origin));
  const launch = (): TelemetryLaunch => (deps.playNow() ? 'play-now' : link ? 'link' : 'normal');

  let platform: TelemetryPlatform = deps.discord ? 'other' : browserFamily(navigator.userAgent);
  // Inside Discord the platform comes from the SDK; events wait for it (it's loaded by now).
  let platformKnown = !deps.discord;
  if (deps.discord)
    void deps
      .loadDiscordSdk()
      .then((sdk) => {
        platform = sdk.platform === 'mobile' ? 'mobile' : 'desktop';
      })
      .catch(() => undefined)
      .finally(() => {
        platformKnown = true;
      });

  const client = createTelemetry({
    enabled: deps.enabled,
    moment: deps.moment,
    envelope: (moment) =>
      buildEnvelope({
        sid,
        version,
        discord: deps.discord,
        platform,
        layout: moment.layout,
        width: moment.width,
        height: moment.height,
        language: navigator.language,
        reducedMotion: reducedMotion.matches,
        launch: launch(),
        exp: moment.exp,
      }),
    hidden: () => document.visibilityState === 'hidden',
    canSend: () => platformKnown && navigator.onLine,
    send(body, hidden) {
      // sendBeacon survives the page going away; it sends text/plain, which the endpoint accepts.
      if (hidden && navigator.sendBeacon?.(ENDPOINT, body)) return;
      void fetch(ENDPOINT, {
        method: 'POST',
        body,
        keepalive: true,
        credentials: 'omit',
        headers: { 'content-type': 'application/json' },
      }).catch(() => undefined);
    },
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (timer) => clearTimeout(timer as number),
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') client.flush(true);
  });
  addEventListener('pagehide', () => client.flush(true));
  // Turning the setting off forgets what's queued.
  deps.onEnabledChange((on) => {
    if (!on) client.clear();
  });

  const { reportError, enrich } = startWatchers({
    router: deps.router,
    track: client.track,
    enabled: deps.enabled,
    discord: deps.discord,
    layout: deps.layout,
    onLayoutChange: deps.onLayoutChange,
    onSocketEvent: deps.onSocketEvent,
  });
  // Events made in the app (settings changes, help opens) get what happened just before them.
  return { track: (name, props, moment) => client.track(name, enrich(name, props), moment), reportError };
}
