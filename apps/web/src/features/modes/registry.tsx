import type { ModeConfigs, ModeId, ModeSetup, SessionView, SessionViewOf } from '@rok/shared';
import { lazy } from 'react';
import { bughouseInfo } from './bughouse';
import { chaosInfo } from './chaos';
import { chaosFfaInfo } from './chaosffa';
import { fourplayerInfo } from './fourplayer';
import { handBrainInfo } from './handbrain';
import { simulInfo } from './simul';
import { standardInfo } from './standard';
import type { ModeInfo, ModeUi, ModeViewSet } from './types';
import { voteInfo } from './vote';

interface ModeEntry<M extends ModeId> {
  info: ModeInfo<M>;
  /** The mode's screens, loaded the first time one renders. */
  load: () => Promise<{ views: ModeViewSet<M> }>;
}

/**
 * Every mode the web app can play, keyed by ModeId. A new mode adds one line here.
 * `satisfies` fails to compile when a mode declared in shared has no entry.
 */
const MODES = {
  bughouse: { info: bughouseInfo, load: () => import('./bughouse/views') },
  chaos: { info: chaosInfo, load: () => import('./chaos/views') },
  chaosffa: { info: chaosFfaInfo, load: () => import('./chaosffa/views') },
  fourplayer: { info: fourplayerInfo, load: () => import('./fourplayer/views') },
  handbrain: { info: handBrainInfo, load: () => import('./handbrain/views') },
  simul: { info: simulInfo, load: () => import('./simul/views') },
  standard: { info: standardInfo, load: () => import('./standard/views') },
  vote: { info: voteInfo, load: () => import('./vote/views') },
} satisfies { [M in ModeId]: ModeEntry<M> };

/** Display order for /play's picker: classic chess first, then the rest as registered. Chaos modes live in their own tab. */
export const MODE_ORDER: readonly ModeId[] = (Object.keys(MODES) as ModeId[])
  .filter((id) => (MODES[id].info.home ?? 'play') === 'play')
  .sort((a, b) => Number(b === 'standard') - Number(a === 'standard'));

export function isModeId(value: unknown): value is ModeId {
  return typeof value === 'string' && Object.hasOwn(MODES, value);
}

function entryOf<M extends ModeId>(id: M): ModeEntry<M> {
  // The registry is keyed by id, so the entry for `id` is ModeEntry<M>; TypeScript can't correlate a mapped lookup.
  return MODES[id] as unknown as ModeEntry<M>;
}

/** A mode's metadata only (tiles, pickers, toasts): never loads its boards. */
export function modeInfo<M extends ModeId>(id: M): ModeInfo<M> {
  return entryOf(id).info;
}

/** Wraps the lazily loaded views so each loads (once) when first rendered. Render them inside Suspense. */
function lazyViews<M extends ModeId>(load: ModeEntry<M>['load']): ModeViewSet<M> {
  return {
    SetupForm: lazy(() => load().then((m) => ({ default: m.views.SetupForm }))),
    GameView: lazy(() => load().then((m) => ({ default: m.views.GameView }))),
    CompactView: lazy(() => load().then((m) => ({ default: m.views.CompactView }))),
  };
}

const uis = new Map<ModeId, unknown>();

/** Info plus lazily loaded views for one mode; the same object every call. */
export function modeUi<M extends ModeId>(id: M): ModeUi<M> {
  let ui = uis.get(id) as ModeUi<M> | undefined;
  if (!ui) {
    const entry = entryOf(id);
    ui = { ...entry.info, ...lazyViews(entry.load) };
    uis.set(id, ui);
  }
  return ui;
}

/**
 * The session's own mode entry, with the session narrowed to it. Use it to render a mode's
 * components for a SessionView of any mode.
 */
export function withModeUi<R>(session: SessionView, render: <M extends ModeId>(ui: ModeUi<M>, session: SessionViewOf<M>) => R): R {
  return render(modeUi(session.mode), session as SessionViewOf<typeof session.mode>);
}

/** Settings summary for any mode's setup, e.g. '3+2'. */
export function describeSetup(setup: ModeSetup): string {
  return modeInfo(setup.mode).describeConfig(setup.config);
}

/** The setup form of `mode`, typed for that mode's config. Render inside Suspense: it loads lazily. */
export function SetupFormFor<M extends ModeId>({
  mode,
  value,
  onChange,
}: {
  mode: M;
  value: ModeConfigs[M];
  onChange: (config: ModeConfigs[M]) => void;
}) {
  const { SetupForm } = modeUi(mode);
  return <SetupForm value={value} onChange={onChange} />;
}
