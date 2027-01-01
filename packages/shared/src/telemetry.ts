import { z } from 'zod';
import { ACHIEVEMENT_IDS } from './achievements';
import { COMMUNITY_CARD_PLACES } from './community';
import { COSMETIC_IDS } from './cosmetics';
import { EXPERIMENT_IDS, type ExperimentVariants, SURVEY_IDS, SURVEYS, type SurveyChoice, variantsOf } from './experiments';
import { DRILL_IDS, OPENING_COURSE_IDS, parseLearnItem } from './learn/catalog';
import { ENDGAME_SKILL_IDS } from './learn/endgames';
import { EXERCISE_SKILLS } from './learn/exercises';
import { CHAOS_VARIANTS } from './modes/chaos';
import { REACTION_EMOTES, STICKER_IDS } from './reactions';
import type { ModeId } from './sessions';

/**
 * Anonymous usage telemetry: the one allowlist of what the client may send (see
 * docs/superpowers/specs/2026-12-05-rok-telemetry-design.md). Every object is strict and every
 * property is an enum, a boolean, a bucketed number or a narrow id pattern, so Discord ids, names,
 * chess.com usernames, IP addresses and anything a person typed have nowhere to go. The server
 * validates each event on its own and drops the ones that don't fit.
 */

export const TELEMETRY_LIMITS = {
  /** Events per batch; the client flushes when it has this many. */
  batchEvents: 50,
  /** Bytes per batch body (the server's body limit). */
  batchBytes: 32 * 1024,
  /** Events the client keeps in memory; the oldest go first when it's full. */
  queueEvents: 500,
  /** The client flushes at least this often while events wait (ms). */
  flushMs: 10_000,
  /** Viewport sizes are rounded down to this many pixels. */
  viewportStep: 40,
  /** Longest masked error message. */
  messageChars: 200,
  /** Stack frames kept per client error. */
  stackFrames: 5,
} as const;

// Bucket edges: a bucketed number is the largest edge at or below the measurement (`bucket`).

/** Timings in milliseconds (launch phases, Web Vitals, RTT). */
export const MS_EDGES = [
  0, 25, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10_000, 15_000, 20_000, 30_000, 60_000,
] as const;
/** Durations in seconds (time hidden or visible, game length). */
export const SECONDS_EDGES = [0, 5, 10, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200] as const;
/** Counts (plies, moves, mistakes, long tasks, reconnect attempts). */
export const COUNT_EDGES = [0, 1, 2, 3, 5, 10, 20, 30, 40, 60, 80, 100, 150, 200] as const;
/** Puzzle ratings. */
export const RATING_EDGES = [0, 400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000] as const;
/** Scores in percent. */
export const PERCENT_EDGES = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
/** Cumulative Layout Shift (unitless). */
export const CLS_EDGES = [0, 0.01, 0.05, 0.1, 0.15, 0.25, 0.5, 1] as const;

/** The largest edge at or below `n` (edges ascending); anything below the first edge or not a number gets the first edge. */
export function bucket<E extends readonly number[]>(n: number, edges: E): E[number] {
  let out: number = edges[0]!;
  for (const edge of edges) {
    if (n >= edge) out = edge;
    else break;
  }
  return out;
}

/** A viewport side rounded down to the 40 px step. */
export const viewportBucket = (px: number): number =>
  Math.max(0, Math.min(VIEWPORT_MAX, Math.floor(px / TELEMETRY_LIMITS.viewportStep) * TELEMETRY_LIMITS.viewportStep));
const VIEWPORT_MAX = 8000;

/**
 * An error message safe to send: URLs, emails, quoted text, anything with a digit (ids, numbers,
 * hashes) masked, whitespace collapsed, cut to 200 characters. Masking a masked message changes nothing,
 * which is how the server checks it.
 */
export function maskMessage(message: string): string {
  // The regexes below are quadratic on long runs; anything past this cut never survives the final slice.
  return message
    .slice(0, TELEMETRY_LIMITS.messageChars * 4)
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S*/gi, '<url>')
    .replace(/[^\s@<>]+@[^\s@<>]+/g, '<email>')
    .replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '<str>')
    .replace(/[\w$-]*\d[\w$-]*/g, (word) => (/^\d+$/.test(word) ? '<n>' : '<id>'))
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim()
    .slice(0, TELEMETRY_LIMITS.messageChars)
    .trim();
}

// Building blocks.

const edges = <E extends readonly [number, ...number[]]>(values: E) => z.literal(values);
const ms = edges(MS_EDGES);
const seconds = edges(SECONDS_EDGES);
const count = edges(COUNT_EDGES);
const rating = edges(RATING_EDGES);
const percent = edges(PERCENT_EDGES);

/** Six digits in a row look like a Discord id or a timestamp, never like a slug of ours. */
const noLongNumbers = (s: string) => !/\d{6}/.test(s);
/** A short code-defined id (glossary term, tip key, setting value); not free text. */
const slug = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9]*(?:[:._/-][a-zA-Z0-9]+)*$/)
  .max(48)
  .refine(noLongNumbers);
/** One piece of a route id between slashes: a path word, a `$param`, `$` (splat) or a `_layout`. */
const ROUTE_SEGMENT = /^(?:[a-z0-9_.-]+|\$[a-zA-Z]*|_[a-zA-Z]+)$/;
/**
 * Checked one segment at a time: a single regex with these overlapping alternatives under `*`
 * backtracks exponentially, and this field is anonymous input.
 */
const isRouteId = (s: string) => {
  if (!s.startsWith('/')) return false;
  const segments = s.slice(1).split('/');
  if (segments.at(-1) === '') segments.pop();
  return segments.every((segment) => ROUTE_SEGMENT.test(segment));
};
/** A route id like `/learn/school/$unit/$lesson`: params stay `$names`, never values. Length aborts first. */
const routeId = z.string().max(80, { abort: true }).refine(isRouteId).refine(noLongNumbers);

/** Game modes as telemetry names them: every session mode plus the ones that run elsewhere. */
export const TELEMETRY_MODES = [
  'standard',
  'fourplayer',
  'bughouse',
  'handbrain',
  'vote',
  'simul',
  'chaos',
  'chaosffa',
  'computer',
  'daily',
  'arena',
  'roundRobin',
] as const;
export type TelemetryMode = (typeof TELEMETRY_MODES)[number];
// A new session mode must be added above (compile error otherwise).
const everySessionMode: Exclude<ModeId, TelemetryMode> extends never ? true : false = true;
void everySessionMode;
const mode = z.enum(TELEMETRY_MODES);

/** `1+0`, `15+10`, `untimed` or `custom` (any other clock). */
const timePreset = z.string().regex(/^(?:\d{1,2}\+\d{1,2}|untimed|custom)$/);

export const TELEMETRY_SURFACES = ['discord', 'web'] as const;
/** Discord's platform inside Discord, the browser family on the web. */
export const TELEMETRY_PLATFORMS = ['desktop', 'mobile', 'chrome', 'safari', 'firefox', 'edge', 'samsung', 'opera', 'other'] as const;
export const TELEMETRY_LAYOUTS = ['focused', 'pip', 'grid', 'web'] as const;
export const TELEMETRY_LAUNCHES = ['normal', 'play-now', 'link'] as const;
export const TELEMETRY_SETTING_KEYS = [
  // `volume`: the master volume in steps of 10 (`v0` to `v100`); `soundCategory`: a kind and its new state (`turn:off`).
  'volume',
  'soundCategory',
  'boardTheme',
  'pieceSet',
  'pieceAnimation',
  'premoves',
  'showOtherGames',
  'beginnerTips',
  'resetTips',
  'telemetry',
  'language',
  'clockPosition',
  'reactions',
] as const;
export const TELEMETRY_VITALS = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const;
/**
 * Stimuli a player just saw or heard, for "what happened just before": every sound effect by name (the web's
 * `SoundName` must stay a subset, which it checks), plus visual ones: confetti, a capture effect, a reaction landing.
 */
export const TELEMETRY_CUES = [
  'move',
  'capture',
  'check',
  'castle',
  'clack',
  'puff',
  'blast',
  'crash',
  'orbital',
  'promote',
  'yourTurn',
  'notify',
  'gameStart',
  'lowTime',
  'tick',
  'joined',
  'left',
  'win',
  'lose',
  'draw',
  'star',
  'streak',
  'oops',
  'click',
  'reaction',
  'confetti',
  'captureFx',
] as const;
export type TelemetryCue = (typeof TELEMETRY_CUES)[number];
/** The game on screen: none, one being played (or watched) live, or one that just ended. */
export const TELEMETRY_PHASES = ['none', 'playing', 'ended'] as const;
export type TelemetryPhase = (typeof TELEMETRY_PHASES)[number];
/** What a repeatedly tapped element is. */
export const TELEMETRY_TAP_TARGETS = ['button', 'link', 'control', 'square', 'text', 'image', 'other'] as const;
export type TelemetryTapTarget = (typeof TELEMETRY_TAP_TARGETS)[number];

const layout = z.enum(TELEMETRY_LAYOUTS);
const phase = z.enum(TELEMETRY_PHASES);

/** The room's experiment variants (`{ clockPosition: 'panel' }`): registry ids and variants only. */
const experimentVariants = z.strictObject(
  Object.fromEntries(EXPERIMENT_IDS.map((id) => [id, z.enum(variantsOf(id)).optional()])),
) as unknown as z.ZodType<ExperimentVariants>;

const SURVEY_CHOICES = [...new Set(SURVEY_IDS.flatMap((id): readonly string[] => SURVEYS[id].choices))] as SurveyChoice[];

/** Fields on every event. */
const envelopeShape = {
  /** Client time, ms since the epoch. */
  t: z.number().int().nonnegative(),
  /** Event number within the launch, from 0. */
  seq: z.number().int().nonnegative(),
  /** Random per launch, memory only. */
  sid: z.string().regex(/^[A-Za-z0-9_-]{16,32}$/),
  /** App version: the git sha baked in at build time, or `dev`. */
  v: z.string().regex(/^(?:[0-9a-f]{7,40}|dev)$/),
  surface: z.enum(TELEMETRY_SURFACES),
  platform: z.enum(TELEMETRY_PLATFORMS),
  layout,
  /** Viewport width and height, rounded down to 40 px (`viewportBucket`). */
  vw: z.number().int().min(0).max(VIEWPORT_MAX).multipleOf(TELEMETRY_LIMITS.viewportStep),
  vh: z.number().int().min(0).max(VIEWPORT_MAX).multipleOf(TELEMETRY_LIMITS.viewportStep),
  /** Language part only (`en`, not `en-US`). */
  lang: z.string().regex(/^[a-z]{2,3}$/),
  reducedMotion: z.boolean(),
  /** play-now: opened from a Play now! button (launch path present); link: from a shared link. */
  launch: z.enum(TELEMETRY_LAUNCHES),
  /** Experiment variants of the room the event happened in; absent outside rooms. */
  exp: experimentVariants.optional(),
};

const event = <N extends string, P extends z.ZodRawShape>(name: N, props: P) =>
  z.strictObject({ name: z.literal(name), ...envelopeShape, ...props });

/** `file:line` or `file:line:column`, file a path without origin (`/assets/index-abc.js`). */
const stackFrame = z
  .string()
  .regex(/^[\w./@-]{1,100}:\d{1,7}(?::\d{1,7})?$/)
  .refine((f) => !f.includes('//'));

const vitalValue = z.union([ms, edges(CLS_EDGES)]);

/**
 * The game on screen when the app hides or closes: its phase, moves so far, time since it started, and whether the page
 * stalled (a long task) or the socket dropped in the 10 s before.
 */
const gameContext = {
  phase: phase.optional(),
  plies: count.optional(),
  gameTime: seconds.optional(),
  lag: z.boolean().optional(),
  wsDrop: z.boolean().optional(),
};

export const telemetryEventSchema = z.discriminatedUnion('name', [
  // App
  event('app_launch', {
    /** Navigation start to first paint, LCP and TTFB. */
    firstPaint: ms.optional(),
    lcp: ms.optional(),
    ttfb: ms.optional(),
    /** Discord SDK ready, sign-in done, first room snapshot (from navigation start). */
    sdkReady: ms.optional(),
    auth: ms.optional(),
    firstSnapshot: ms.optional(),
  }),
  event('screen_view', { route: routeId }),
  /** `duration`: how long the app was visible before it was hidden. */
  event('app_hidden', { duration: seconds, ...gameContext }),
  /** The page is unloading (Activity closed, tab closed): the screen, time on it, and the game state. */
  event('app_close', { route: routeId, onScreen: seconds, ...gameContext }),
  /**
   * Leaving a screen: visible time on it, whether it was a bounce (under 2 s), taps, taps on nothing interactive,
   * bursts of repeated taps, and how long the first tap on something interactive took.
   */
  event('screen_leave', {
    route: routeId,
    stay: seconds,
    bounce: z.boolean(),
    taps: count,
    deadTaps: count,
    rageTaps: count,
    firstTap: ms.optional(),
  }),
  /** Three or more taps on the same element within a second: what kind of element, and whether it does anything. */
  event('rage_tap', { route: routeId, target: z.enum(TELEMETRY_TAP_TARGETS), interactive: z.boolean() }),
  /** `duration`: how long the app was hidden. */
  event('app_visible', { duration: seconds }),
  event('layout_change', { from: layout }),
  event('fullscreen', { on: z.boolean() }),
  // Health
  event('client_error', {
    kind: z.enum(['error', 'rejection', 'boundary']),
    error: z.string().regex(/^[A-Za-z][A-Za-z0-9_$]{0,39}$/),
    // Length aborts first, so the masking regexes never run on a long string.
    message: z
      .string()
      .max(TELEMETRY_LIMITS.messageChars, { abort: true })
      .refine((m) => maskMessage(m) === m, 'not masked'),
    stackHash: z.string().regex(/^[0-9a-f]{8,16}$/),
    frames: z.array(stackFrame).max(TELEMETRY_LIMITS.stackFrames),
    route: routeId,
  }),
  event('ws_state', {
    state: z.enum(['open', 'close']),
    /** WebSocket close code. */
    code: z.number().int().min(1000).max(4999).optional(),
    attempt: count,
  }),
  event('rtt_sample', { rtt: ms }),
  event('long_tasks', { count }),
  event('vital', {
    metric: z.enum(TELEMETRY_VITALS),
    /** ms on `MS_EDGES`; CLS on `CLS_EDGES`. */
    value: vitalValue,
    rating: z.enum(['good', 'needs-improvement', 'poor']),
  }).refine((e) => (e.metric === 'CLS' ? (CLS_EDGES as readonly number[]) : (MS_EDGES as readonly number[])).includes(e.value), {
    message: 'value off the metric’s bucket edges',
  }),
  // Play
  event('mode_pick', { mode }),
  event('setup_change', {
    mode,
    time: timePreset.optional(),
    color: z.enum(['white', 'black', 'random']).optional(),
  }),
  event('challenge', { action: z.enum(['sent', 'accepted', 'declined', 'expired']), mode: mode.optional() }),
  event('table', { action: z.enum(['opened', 'started', 'left']), mode: mode.optional() }),
  event('game_start', {
    mode,
    time: timePreset.optional(),
    seats: z.number().int().min(1).max(16),
    botLevel: z.number().int().min(1).max(20).optional(),
  }),
  event('game_end', {
    mode,
    reason: slug,
    outcome: z.enum(['win', 'loss', 'draw', 'aborted', 'watching']),
    duration: seconds,
    plies: count,
  }),
  event('keep_playing', { choice: z.enum(['keep', 'take']), timeout: z.boolean() }),
  event('give_time', { mode: mode.optional() }),
  event('rematch', { action: z.enum(['offered', 'accepted', 'declined']), mode: mode.optional() }),
  event('watch_all', { action: z.enum(['opened', 'focused']) }),
  /** Find an opponent: looking, giving up, or ready for the one found. */
  event('find_opponent', { action: z.enum(['search', 'stop', 'ready']) }),
  /** The Friends page: Discord friends shared or not, a challenge sent, a friend told about Rok. */
  event('friends', { action: z.enum(['connected', 'refused', 'challenged', 'invited']) }),
  event('simul', { role: z.enum(['host', 'friend']), boards: z.number().int().min(1).max(16) }),
  /** A reaction sent in a game: which emote or sticker and whether it was dropped on a spot, to count what people use. */
  event('reaction', { emote: z.enum(REACTION_EMOTES).optional(), sticker: z.enum(STICKER_IDS).optional(), placed: z.boolean().optional() }),
  event('chaos', {
    format: z.enum(['duel', 'ffa', 'queue']),
    variant: z.enum(CHAOS_VARIANTS),
    guests: z.boolean(),
    fog: z.boolean(),
    draft: z.boolean(),
    rolled: z.boolean(),
  }),
  // Daily quest
  event('quest_start', {}),
  event('quest_end', {
    result: z.enum(['won', 'failed']),
    /** Sent by pages from before stars came after the quest. */
    stars: z.number().int().min(0).max(3).optional(),
    moves: count,
  }),
  event('quest_recap_post', {}),
  event('quest_play_now', {}),
  // Learn
  event('lesson', {
    /** A School progress id, `school/<unit>/<lesson>`. */
    id: z
      .string()
      .max(64)
      .refine((id) => parseLearnItem(id)?.kind === 'school', 'not a School lesson'),
    action: z.enum(['started', 'finished']),
    stars: z.number().int().min(0).max(3).optional(),
    mistakes: count.optional(),
  }),
  event('puzzle', { rating, solved: z.boolean(), hint: z.boolean() }),
  /** The placement check: puzzles solved out of 6, and whether that passed. */
  event('placement', { solved: z.number().int().min(0).max(6), passed: z.boolean() }),
  event('exercise', {
    skill: z.enum(EXERCISE_SKILLS),
    level: z.number().int().min(1).max(10),
    passed: z.boolean(),
    score: percent,
  }),
  event('openings', { course: z.enum(OPENING_COURSE_IDS), result: z.enum(['started', 'passed', 'failed']) }),
  event('endgame', {
    drill: z.enum([...DRILL_IDS, ...ENDGAME_SKILL_IDS]),
    result: z.enum(['win', 'draw', 'loss', 'quit']),
  }),
  // UI
  event('help_open', { kind: z.enum(['howTo', 'infoHint', 'term']), id: slug, route: routeId.optional(), onScreen: seconds.optional() }),
  /**
   * Booleans and enum values only, with what happened just before: the last sound or effect in the past minute and how
   * long ago, the screen before this one, time on this screen, and the game phase there.
   */
  event('setting', {
    key: z.enum(TELEMETRY_SETTING_KEYS),
    value: z.union([z.boolean(), slug]),
    cue: z.enum(TELEMETRY_CUES).optional(),
    cueAgo: ms.optional(),
    from: routeId.optional(),
    onScreen: seconds.optional(),
    phase: phase.optional(),
  }),
  event('tip_dismiss', { id: slug }),
  // Achievements and cosmetics: registry ids only.
  event('achievement_unlock', { achievement: z.enum(ACHIEVEMENT_IDS) }),
  event('cosmetic_equip', { item: z.enum(COSMETIC_IDS) }),
  /** The "Join the Rok server" invite: shown (once per place a day), Join tapped, or closed. */
  event('community_card', { action: z.enum(['shown', 'joined', 'dismissed']), place: z.enum(COMMUNITY_CARD_PLACES) }),
  // Surveys: one of the survey's fixed choices, never free text.
  event('survey_answer', { survey: z.enum(SURVEY_IDS), choice: z.enum(SURVEY_CHOICES) }).refine(
    (e) => (SURVEYS[e.survey].choices as readonly string[]).includes(e.choice),
    { message: 'not a choice of this survey' },
  ),
  event('survey_dismiss', { survey: z.enum(SURVEY_IDS) }),
]);

export type TelemetryEvent = z.infer<typeof telemetryEventSchema>;
export type TelemetryEventName = TelemetryEvent['name'];

/** What a note is about, as the privacy page lists it; surveys have their own section there. */
export type TelemetryTopic =
  | 'screens'
  | 'performance'
  | 'games'
  | 'reactions'
  | 'quest'
  | 'learning'
  | 'progress'
  | 'community'
  | 'help'
  | 'surveys';

/**
 * The topic of every event. The privacy page (`features/legal/PrivacyPage.tsx`) has one line per topic, so a new
 * event needs a topic here, and a new topic needs its line there: the page can't fall behind what the app sends.
 */
export const TELEMETRY_TOPICS: Record<TelemetryEventName, TelemetryTopic> = {
  app_launch: 'performance',
  screen_view: 'screens',
  app_hidden: 'screens',
  app_close: 'screens',
  screen_leave: 'screens',
  rage_tap: 'screens',
  app_visible: 'screens',
  layout_change: 'screens',
  fullscreen: 'screens',
  client_error: 'performance',
  ws_state: 'performance',
  rtt_sample: 'performance',
  long_tasks: 'performance',
  vital: 'performance',
  mode_pick: 'games',
  setup_change: 'games',
  challenge: 'games',
  table: 'games',
  game_start: 'games',
  game_end: 'games',
  keep_playing: 'games',
  give_time: 'games',
  rematch: 'games',
  watch_all: 'games',
  find_opponent: 'games',
  friends: 'games',
  simul: 'games',
  reaction: 'reactions',
  chaos: 'games',
  quest_start: 'quest',
  quest_end: 'quest',
  quest_recap_post: 'quest',
  quest_play_now: 'quest',
  lesson: 'learning',
  puzzle: 'learning',
  placement: 'learning',
  exercise: 'learning',
  openings: 'learning',
  endgame: 'learning',
  help_open: 'help',
  setting: 'help',
  tip_dismiss: 'help',
  achievement_unlock: 'progress',
  cosmetic_equip: 'progress',
  community_card: 'community',
  survey_answer: 'surveys',
  survey_dismiss: 'surveys',
};
export type TelemetryEnvelope = z.infer<z.ZodObject<typeof envelopeShape>>;
/** Each event's own properties, keyed by name: what `track(name, props)` takes. */
export type TelemetryEventProps = {
  [N in TelemetryEventName]: Omit<Extract<TelemetryEvent, { name: N }>, 'name' | keyof TelemetryEnvelope>;
};
export type TelemetrySurface = TelemetryEnvelope['surface'];
export type TelemetryPlatform = TelemetryEnvelope['platform'];
export type TelemetryLayout = TelemetryEnvelope['layout'];
export type TelemetryLaunch = TelemetryEnvelope['launch'];

/**
 * The body of `POST /api/telemetry`: the envelope travels on every event. Events are checked one by
 * one (`telemetryEventSchema`), so the batch itself only bounds the list.
 */
export const telemetryBatchSchema = z.strictObject({
  events: z.array(z.unknown()).min(1).max(TELEMETRY_LIMITS.batchEvents),
});
export interface TelemetryBatch {
  events: TelemetryEvent[];
}
