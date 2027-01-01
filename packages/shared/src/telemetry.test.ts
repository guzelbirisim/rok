import { describe, expect, it } from 'vitest';
import {
  bucket,
  COUNT_EDGES,
  MS_EDGES,
  maskMessage,
  type TelemetryEnvelope,
  type TelemetryEventName,
  type TelemetryEventProps,
  telemetryBatchSchema,
  telemetryEventSchema,
  viewportBucket,
} from './telemetry';

const envelope: TelemetryEnvelope = {
  t: 1_764_900_000_000,
  seq: 3,
  sid: 'q8Zr0_kT3vX-a1b2c3d4',
  v: '3f9c2ab',
  surface: 'discord',
  platform: 'desktop',
  layout: 'focused',
  vw: 1000,
  vh: 560,
  lang: 'en',
  reducedMotion: false,
  launch: 'play-now',
};

/** One example of every documented event, typed so a new event must be added here. */
const examples: { [N in TelemetryEventName]: TelemetryEventProps[N] } = {
  app_launch: { firstPaint: 300, lcp: 750, ttfb: 100, sdkReady: 1000, auth: 1500, firstSnapshot: 2000 },
  screen_view: { route: '/learn/school/$unit/$lesson' },
  app_hidden: { duration: 60, phase: 'playing', plies: 20, gameTime: 300, lag: false, wsDrop: true },
  app_close: { route: '/s/$id', onScreen: 120, phase: 'ended', plies: 40 },
  screen_leave: { route: '/computer', stay: 5, bounce: false, taps: 3, deadTaps: 1, rageTaps: 0, firstTap: 1500 },
  rage_tap: { route: '/play', target: 'button', interactive: true },
  app_visible: { duration: 5 },
  layout_change: { from: 'pip' },
  fullscreen: { on: true },
  client_error: {
    kind: 'error',
    error: 'TypeError',
    message: maskMessage("Cannot read properties of undefined (reading 'id') at 12"),
    stackHash: '9f86d081',
    frames: ['/assets/index-BX3kq.js:1:23456', 'assets/vendor.js:2'],
    route: '/g/$id',
  },
  ws_state: { state: 'close', code: 1006, attempt: 2 },
  rtt_sample: { rtt: 75 },
  long_tasks: { count: 3 },
  vital: { metric: 'INP', value: 200, rating: 'good' },
  mode_pick: { mode: 'bughouse' },
  setup_change: { mode: 'standard', time: '3+2', color: 'random' },
  challenge: { action: 'accepted', mode: 'standard' },
  table: { action: 'opened', mode: 'fourplayer' },
  game_start: { mode: 'computer', time: 'untimed', seats: 2, botLevel: 4 },
  game_end: { mode: 'vote', reason: 'checkmate', outcome: 'watching', duration: 600, plies: 60 },
  keep_playing: { choice: 'keep', timeout: false },
  give_time: { mode: 'standard' },
  rematch: { action: 'offered', mode: 'handbrain' },
  watch_all: { action: 'focused' },
  find_opponent: { action: 'search' },
  friends: { action: 'connected' },
  simul: { role: 'host', boards: 4 },
  reaction: { emote: 'tomato' },
  chaos: { format: 'duel', variant: 'atomic', guests: true, fog: false, draft: false, rolled: true },
  quest_start: {},
  quest_end: { result: 'won', stars: 3, moves: 30 },
  quest_recap_post: {},
  quest_play_now: {},
  lesson: { id: 'school/pieces/rook', action: 'finished', stars: 2, mistakes: 1 },
  puzzle: { rating: 1200, solved: true, hint: false },
  placement: { solved: 5, passed: true },
  exercise: { skill: 'counting', level: 2, passed: true, score: 90 },
  openings: { course: 'italian', result: 'passed' },
  endgame: { drill: 'rook-mate', result: 'win' },
  help_open: { kind: 'term', id: 'en-passant', route: '/learn', onScreen: 10 },
  setting: { key: 'volume', value: 'v20', cue: 'gameStart', cueAgo: 2000, from: '/s/$id', onScreen: 5, phase: 'playing' },
  tip_dismiss: { id: 'lobby-first-visit' },
  achievement_unlock: { achievement: 'first-win' },
  cosmetic_equip: { item: 'gold' },
  community_card: { action: 'joined', place: 'first_win' },
  survey_answer: { survey: 'gameFeel', choice: 'confusing' },
  survey_dismiss: { survey: 'gameFeel' },
};

const make = <N extends TelemetryEventName>(name: N, props: TelemetryEventProps[N] = examples[name]) => ({ name, ...envelope, ...props });
const accepts = (event: unknown) => telemetryEventSchema.safeParse(event).success;

describe('telemetry schema', () => {
  it('accepts every documented event', () => {
    const names = telemetryEventSchema.options.map((o) => o.shape.name.value);
    expect(Object.keys(examples).sort()).toEqual([...names].sort());
    for (const name of names) expect(telemetryEventSchema.safeParse(make(name)).error).toBeUndefined();
  });

  it('rejects unknown events and any field outside the allowlist', () => {
    expect(accepts({ ...envelope, name: 'page_view' })).toBe(false);
    for (const extra of ['userId', 'guildId', 'channelId', 'messageId', 'username', 'avatar', 'chesscom', 'ip', 'text']) {
      expect(accepts({ ...make('quest_start'), [extra]: 'x' })).toBe(false);
    }
  });

  it('rejects ids, names and free text where ids or enums belong', () => {
    // A Discord snowflake, a person's name, a typed sentence.
    expect(accepts(make('tip_dismiss', { id: '123456789012345678' }))).toBe(false);
    expect(accepts(make('help_open', { kind: 'term', id: 'Alice Smith' }))).toBe(false);
    expect(accepts(make('setting', { key: 'boardTheme', value: 'my board is cool' }))).toBe(false);
    expect(accepts(make('screen_view', { route: '/g/1234567890123' }))).toBe(false);
    expect(accepts(make('screen_view', { route: '/profile?user=alice' }))).toBe(false);
    expect(accepts(make('game_end', { ...examples.game_end, reason: 'resigned after Bob said hi' }))).toBe(false);
    expect(accepts(make('lesson', { ...examples.lesson, id: 'school/pieces/alice' }))).toBe(false);
    expect(accepts({ ...make('quest_start'), lang: 'en-US' })).toBe(false);
    expect(accepts({ ...make('quest_start'), sid: 'alice' })).toBe(false);
  });

  it('takes only the community invite places and actions', () => {
    for (const place of ['first_win', 'quest', 'you', 'whats_new'] as const) {
      for (const action of ['shown', 'joined', 'dismissed'] as const) expect(accepts(make('community_card', { action, place }))).toBe(true);
    }
    expect(accepts(make('community_card', { action: 'clicked' as 'joined', place: 'quest' }))).toBe(false);
    expect(accepts(make('community_card', { action: 'shown', place: 'settings' as 'quest' }))).toBe(false);
    expect(accepts({ ...make('community_card'), guildId: '1578899395435438200' })).toBe(false);
  });

  it('accepts only masked error messages and origin-free frames', () => {
    const error = examples.client_error;
    expect(accepts(make('client_error', { ...error, message: 'Game 4f7a91c not found for user 1234567890' }))).toBe(false);
    expect(accepts(make('client_error', { ...error, message: 'Name "Alice" taken' }))).toBe(false);
    expect(accepts(make('client_error', { ...error, frames: ['https://1234.discordsays.com/assets/a.js:1:2'] }))).toBe(false);
    expect(accepts(make('client_error', { ...error, frames: Array(6).fill('/a.js:1') }))).toBe(false);
  });

  it('rejects hostile route ids and long messages without backtracking', () => {
    const error = examples.client_error;
    for (const route of ['/', '/play/', '/_app/g/$id', '/$', '/_authedX/learn']) {
      expect(accepts(make('screen_view', { route })), route).toBe(true);
    }
    const started = Date.now();
    expect(accepts(make('screen_view', { route: `/${'_a/'.repeat(25)}!` }))).toBe(false);
    expect(accepts(make('screen_view', { route: `/${'_a/'.repeat(5000)}!` }))).toBe(false);
    expect(accepts(make('client_error', { ...error, message: 'a'.repeat(30_000) }))).toBe(false);
    expect(accepts(make('client_error', { ...error, message: `${'a'.repeat(15_000)} ${'b.'.repeat(7_500)}` }))).toBe(false);
    expect(Date.now() - started).toBeLessThan(100);
  });

  it('accepts only bucket edges for numbers', () => {
    expect(accepts(make('rtt_sample', { rtt: 76 as 75 }))).toBe(false);
    expect(accepts(make('vital', { metric: 'CLS', value: 0.1, rating: 'good' }))).toBe(true);
    expect(accepts(make('vital', { metric: 'LCP', value: 0.1, rating: 'good' }))).toBe(false);
    expect(accepts({ ...make('quest_start'), vw: 1001 })).toBe(false);
  });

  it('accepts only registry experiments and variants, and only a survey’s own choices', () => {
    expect(accepts({ ...make('quest_start'), exp: { clockPosition: 'panel' } })).toBe(true);
    expect(accepts({ ...make('quest_start'), exp: {} })).toBe(true);
    expect(accepts({ ...make('quest_start'), exp: { clockPosition: 'left' } })).toBe(false);
    expect(accepts({ ...make('quest_start'), exp: { roomId: 'board' } })).toBe(false);
    expect(accepts({ ...make('quest_start'), exp: 'clockPosition:board' })).toBe(false);
    expect(accepts(make('survey_answer', { survey: 'gameFeel', choice: 'meh' as 'ok' }))).toBe(false);
    expect(accepts(make('survey_answer', { survey: 'otherSurvey' as 'gameFeel', choice: 'ok' }))).toBe(false);
    expect(accepts({ ...make('survey_answer'), text: 'it was fun' })).toBe(false);
  });

  it('bounds batches', () => {
    expect(telemetryBatchSchema.safeParse({ events: Array(50).fill({}) }).success).toBe(true);
    expect(telemetryBatchSchema.safeParse({ events: Array(51).fill({}) }).success).toBe(false);
    expect(telemetryBatchSchema.safeParse({ events: [] }).success).toBe(false);
    expect(telemetryBatchSchema.safeParse({ events: [{}], user: 'x' }).success).toBe(false);
  });
});

describe('bucket', () => {
  it('rounds down to the nearest edge', () => {
    expect(bucket(333, MS_EDGES)).toBe(300);
    expect(bucket(0, MS_EDGES)).toBe(0);
    expect(bucket(-5, COUNT_EDGES)).toBe(0);
    expect(bucket(Number.NaN, COUNT_EDGES)).toBe(0);
    expect(bucket(1e9, COUNT_EDGES)).toBe(200);
    expect(viewportBucket(1279)).toBe(1240);
  });
});

describe('maskMessage', () => {
  it('masks urls, emails, quoted text and anything with digits, and is stable', () => {
    const masked = maskMessage('Failed  "Alice" at https://rok.example/g/abc user@mail.com id 1234567 game abc12\n');
    expect(masked).toBe('Failed <str> at <url> <email> id <n> game <id>');
    expect(maskMessage(masked)).toBe(masked);
    expect(maskMessage('x'.repeat(500))).toHaveLength(200);
    const started = Date.now();
    expect(maskMessage(`${'a'.repeat(15_000)}${'-'.repeat(15_000)}`)).toHaveLength(200);
    expect(Date.now() - started).toBeLessThan(50);
  });
});
