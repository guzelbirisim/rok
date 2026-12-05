// Anonymous usage telemetry (docs/superpowers/specs/2026-12-05-rok-telemetry-design.md). This file is in
// the first load, so it only holds events: the transport, envelope and watchers live in ./runtime,
// loaded after the first paint, which then sends what was held here.
import type { ExperimentVariants, TelemetryEventName, TelemetryEventProps } from '@rok/shared';
import type { AnyRouter } from '@tanstack/react-router';
import { isDiscord, launchPath, loadDiscordSdk } from '@/lib/discord';
import { onSocketEvent } from '@/lib/trpc';
import { currentLayoutMode, onLayoutModeChange } from '@/stores/layout';
import { useSettings } from '@/stores/settings';
import type { Moment, Track } from './client';
import type { Runtime } from './runtime';
import type { ErrorKind } from './watchers';

/** Tests never make events. */
const testRun = import.meta.env.MODE === 'test';
/** Held events and errors before the runtime loads; capped so a stalled load can't grow memory. */
const MAX_HELD = 200;

const on = () => !testRun && useSettings.getState().usageData;
/** The current room's experiment variants, set by the room provider; every event carries them. */
let experiments: ExperimentVariants | undefined;
const moment = (): Moment => ({ t: Date.now(), layout: currentLayoutMode(), width: innerWidth, height: innerHeight, exp: experiments });

/** The room changed: events from now on carry its experiment variants (or none outside rooms). */
export function setTelemetryExperiments(variants: ExperimentVariants | undefined): void {
  experiments = variants;
}

let runtime: Runtime | null = null;
/** Events made before the runtime loaded, each replayed with the moment it was made. */
let held: ((track: Track) => void)[] = [];
let heldErrors: [unknown, ErrorKind][] = [];
let playNow = false;

/** Records one anonymous event (nothing when the setting is off). Keep calls out of render: effects and handlers only. */
export function track<N extends TelemetryEventName>(name: N, props: TelemetryEventProps[N]): void {
  if (!on()) return;
  if (runtime) runtime.track(name, props);
  else if (held.length < MAX_HELD) {
    const at = moment();
    held.push((runtimeTrack) => runtimeTrack(name, props, at));
  }
}

/** Reports a crash: masked message, error name, stack hash and the top frames, never the stack itself. */
export function reportError(error: unknown, kind: ErrorKind): void {
  if (!on()) return;
  if (runtime) runtime.reportError(error, kind);
  else if (heldErrors.length < 10) heldErrors.push([error, kind]);
}

/** A Play now! button in a Discord message opened this launch. */
export function markPlayNowLaunch(): void {
  playNow = true;
}

let started = false;
let loading = false;

function load(router: AnyRouter): void {
  if (runtime || loading || !on()) return;
  loading = true;
  void import('./runtime')
    .then(({ startRuntime }) => {
      runtime = startRuntime({
        router,
        enabled: on,
        onEnabledChange: (listener) => useSettings.subscribe((s, prev) => s.usageData !== prev.usageData && listener(s.usageData)),
        discord: isDiscord,
        launchPath,
        playNow: () => playNow,
        loadDiscordSdk,
        moment,
        layout: currentLayoutMode,
        onLayoutChange: onLayoutModeChange,
        onSocketEvent,
      });
      for (const replay of held) replay(runtime.track);
      for (const [error, kind] of heldErrors) runtime.reportError(error, kind);
      held = [];
      heldErrors = [];
    })
    .catch(() => undefined)
    .finally(() => {
      loading = false;
    });
}

/** Starts telemetry once per page: crash reports now, the runtime after the first paint. */
export function startTelemetry(router: AnyRouter): void {
  if (started || testRun) return;
  started = true;
  addEventListener('error', (e) => reportError(e.error ?? e.message, 'error'));
  addEventListener('unhandledrejection', (e) => reportError(e.reason, 'rejection'));
  // Turning the setting off forgets held events; turning it on loads the runtime if it never ran.
  useSettings.subscribe((s, prev) => {
    if (s.usageData === prev.usageData) return;
    if (s.usageData) load(router);
    else held = [];
  });
  const afterPaint = () => setTimeout(() => load(router), 1_000);
  if (document.readyState === 'complete') afterPaint();
  else addEventListener('load', afterPaint, { once: true });
}
