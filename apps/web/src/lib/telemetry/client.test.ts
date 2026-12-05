import { telemetryBatchSchema, telemetryEventSchema } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildEnvelope, createTelemetry, type EnvelopeInput } from './client';
import { FLUSH_MS } from './queue';

const INPUT: EnvelopeInput = {
  sid: '0123456789abcdef0123456789abcdef',
  version: '32a15ed',
  discord: false,
  platform: 'firefox',
  layout: 'focused',
  width: 1279,
  height: 719,
  language: 'tr-TR',
  reducedMotion: true,
  launch: 'normal',
};

describe('buildEnvelope', () => {
  it('describes a website visit', () => {
    expect(buildEnvelope(INPUT)).toEqual({
      sid: INPUT.sid,
      v: '32a15ed',
      surface: 'web',
      platform: 'firefox',
      layout: 'web',
      vw: 1240,
      vh: 680,
      lang: 'tr',
      reducedMotion: true,
      launch: 'normal',
    });
  });

  it('reports the Discord layout inside Discord, and `dev` for an unknown version', () => {
    const env = buildEnvelope({ ...INPUT, discord: true, platform: 'mobile', layout: 'pip', version: 'v1.2.3', launch: 'play-now' });
    expect(env).toMatchObject({ surface: 'discord', platform: 'mobile', layout: 'pip', v: 'dev', launch: 'play-now' });
  });

  it('carries the room’s experiment variants, and leaves them out outside rooms', () => {
    const event = { name: 'quest_start', t: 1, seq: 0, ...buildEnvelope({ ...INPUT, exp: { clockPosition: 'panel' } }) };
    expect(event.exp).toEqual({ clockPosition: 'panel' });
    expect(telemetryEventSchema.safeParse(event).success).toBe(true);
    expect(buildEnvelope({ ...INPUT, exp: {} })).not.toHaveProperty('exp');
  });
});

function setup(options: { enabled?: () => boolean; hidden?: () => boolean } = {}) {
  const sent: { body: string; hidden: boolean }[] = [];
  let now = 1_700_000_000_000;
  const client = createTelemetry({
    enabled: options.enabled ?? (() => true),
    moment: () => ({ t: now++, layout: 'focused', width: INPUT.width, height: INPUT.height }),
    envelope: (at) => buildEnvelope({ ...INPUT, layout: at.layout, width: at.width, height: at.height }),
    hidden: options.hidden ?? (() => false),
    canSend: () => true,
    send: (body, hidden) => sent.push({ body, hidden }),
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (t) => clearTimeout(t as number),
  });
  const events = () => sent.flatMap((s) => (JSON.parse(s.body) as { events: Record<string, unknown>[] }).events);
  return { client, sent, events };
}

describe('createTelemetry', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends events the server schema accepts, numbered from 0, in a valid batch', () => {
    const { client, sent, events } = setup();
    client.track('screen_view', { route: '/learn/school/$unit/$lesson' });
    client.track('game_end', { mode: 'standard', reason: 'checkmate', outcome: 'win', duration: 300, plies: 40 });
    vi.advanceTimersByTime(FLUSH_MS);
    expect(sent).toHaveLength(1);
    expect(telemetryBatchSchema.safeParse(JSON.parse(sent[0]!.body)).success).toBe(true);
    const list = events();
    expect(list.map((e) => [e.name, e.seq])).toEqual([
      ['screen_view', 0],
      ['game_end', 1],
    ]);
    for (const e of list) expect(telemetryEventSchema.safeParse(e).error).toBeUndefined();
  });

  it('makes and sends nothing while the setting is off', () => {
    let on = false;
    const { client, sent } = setup({ enabled: () => on });
    for (let i = 0; i < 60; i++) client.track('quest_start', {});
    client.flush(true);
    vi.advanceTimersByTime(FLUSH_MS * 3);
    expect(sent).toHaveLength(0);
    on = true;
    client.track('quest_start', {});
    client.flush();
    expect(sent).toHaveLength(1);
  });

  it('sends events made while the page is hidden at once, by beacon, in one batch', async () => {
    const { client, sent, events } = setup({ hidden: () => true });
    client.track('app_hidden', { duration: 60 });
    client.track('vital', { metric: 'CLS', value: 0.1, rating: 'needs-improvement' });
    expect(sent).toHaveLength(0);
    await Promise.resolve();
    expect(sent.map((s) => s.hidden)).toEqual([true]);
    expect(events().map((e) => e.name)).toEqual(['app_hidden', 'vital']);
  });

  it('builds an event held before the runtime loaded with the time and window it was made in', () => {
    const { client, events } = setup();
    client.track('screen_view', { route: '/play' }, { t: 42, layout: 'focused', width: 400, height: 225 });
    client.flush();
    expect(events()[0]).toMatchObject({ t: 42, vw: 400, vh: 200, seq: 0 });
  });

  it('clear drops what is queued', () => {
    const { client, sent } = setup();
    client.track('quest_start', {});
    client.clear();
    vi.advanceTimersByTime(FLUSH_MS);
    expect(sent).toHaveLength(0);
  });
});
