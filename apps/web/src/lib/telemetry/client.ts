// Part of the lazy telemetry runtime (see ./runtime).
import {
  type ExperimentVariants,
  type TelemetryEnvelope,
  type TelemetryEvent,
  type TelemetryEventName,
  type TelemetryEventProps,
  type TelemetryLaunch,
  type TelemetryPlatform,
  viewportBucket,
} from '@rok/shared';
import { languagePart } from './helpers';
import { createQueue } from './queue';

/** The envelope fields that stay the same within a launch or are read fresh for each event. */
export type EnvelopeBase = Omit<TelemetryEnvelope, 't' | 'seq'>;

export interface EnvelopeInput {
  sid: string;
  version: string;
  discord: boolean;
  platform: TelemetryPlatform;
  /** The layout hook's mode; the website reports `web`. */
  layout: 'focused' | 'pip' | 'grid';
  width: number;
  height: number;
  language: string;
  reducedMotion: boolean;
  launch: TelemetryLaunch;
  /** The current room's experiment variants, if in a room. */
  exp?: ExperimentVariants;
}

export function buildEnvelope(input: EnvelopeInput): EnvelopeBase {
  return {
    sid: input.sid,
    v: /^(?:[0-9a-f]{7,40}|dev)$/.test(input.version) ? input.version : 'dev',
    surface: input.discord ? 'discord' : 'web',
    platform: input.platform,
    layout: input.discord ? input.layout : 'web',
    vw: viewportBucket(input.width),
    vh: viewportBucket(input.height),
    lang: languagePart(input.language),
    reducedMotion: input.reducedMotion,
    launch: input.launch,
    ...(input.exp && Object.keys(input.exp).length > 0 && { exp: input.exp }),
  };
}

/** What can change between events, read when an event is made (it may be built and sent later). */
export interface Moment {
  t: number;
  layout: EnvelopeInput['layout'];
  width: number;
  height: number;
  exp?: ExperimentVariants;
}

export interface TelemetryDeps {
  /** The setting is on (and this isn't a test run). Checked for every event: off means none are made. */
  enabled(): boolean;
  moment(): Moment;
  envelope(moment: Moment): EnvelopeBase;
  /** The page is hidden: events made now are sent at once by beacon, the page may not come back. */
  hidden(): boolean;
  canSend(): boolean;
  send(body: string, hidden: boolean): void;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(timer: unknown): void;
}

export type Track = <N extends TelemetryEventName>(name: N, props: TelemetryEventProps[N], moment?: Moment) => void;

export interface TelemetryClient {
  /** `moment` is given for events the shell held before this runtime loaded. */
  track: Track;
  flush(hidden?: boolean): void;
  clear(): void;
}

export function createTelemetry(deps: TelemetryDeps): TelemetryClient {
  let seq = 0;
  let beaconPending = false;
  const queue = createQueue<TelemetryEvent>({
    send: deps.send,
    serialize: (events) => JSON.stringify({ events }),
    setTimer: deps.setTimer,
    clearTimer: deps.clearTimer,
    canSend: deps.canSend,
  });
  return {
    track(name, props, moment = deps.moment()) {
      if (!deps.enabled()) return;
      queue.push({ name, ...deps.envelope(moment), t: Math.round(moment.t), seq: seq++, ...props } as TelemetryEvent);
      // Web Vitals and app_hidden report while the page hides: send them before it goes, in one beacon.
      if (deps.hidden() && !beaconPending) {
        beaconPending = true;
        queueMicrotask(() => {
          beaconPending = false;
          queue.flush(true);
        });
      }
    },
    flush: queue.flush,
    clear: queue.clear,
  };
}
