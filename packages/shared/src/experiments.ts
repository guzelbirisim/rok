// Kept free of zod and other imports so any part of the app can read the registry cheaply.

/**
 * A/B experiments and light surveys. Variants are assigned per room (one Discord Activity instance,
 * one website room) on the server and sent with the room snapshot, so everyone in the same Activity
 * sees the same thing: a screen share never shows another player a different UI.
 *
 * Only presentation may vary: layout, visuals and copy. Never rules, clocks, matching, ratings or
 * scoring. An experiment that changes how a game plays or is counted doesn't belong here; reviewers
 * reject it. A player's explicit setting always beats the variant.
 */

export interface ExperimentDef {
  /** What changes for players and what we want to learn. */
  description: string;
  /** Off: every room gets `control` and the experiment isn't sent with snapshots or telemetry. */
  active: boolean;
  /** Variant ids and their relative weights (any positive numbers). */
  variants: Readonly<Record<string, number>>;
  /** What rooms get when the experiment is off, and screens outside any room. */
  control: string;
}

export const EXPERIMENTS = {
  // Ended: players asked for chess.com style clocks on the board edges, so every room defaults to
  // `board`. Kept so old telemetry still parses; the Clock position setting still offers the panel.
  clockPosition: {
    description:
      'Where the clocks sit by default during a game: on the board edge next to each player, or in the big seat cards beside the board. A player who picks a clock position in Settings keeps it.',
    active: false,
    variants: { board: 1, panel: 1 },
    control: 'board',
  },
} as const satisfies Record<string, ExperimentDef>;

export type ExperimentId = keyof typeof EXPERIMENTS;
export type VariantOf<E extends ExperimentId> = keyof (typeof EXPERIMENTS)[E]['variants'] & string;
/** The variant of each active experiment in a room, as the snapshot and telemetry carry them. */
export type ExperimentVariants = { [E in ExperimentId]?: VariantOf<E> };

export const EXPERIMENT_IDS = Object.keys(EXPERIMENTS) as ExperimentId[];

export const variantsOf = <E extends ExperimentId>(id: E): VariantOf<E>[] => Object.keys(EXPERIMENTS[id].variants) as VariantOf<E>[];

/** Where a survey may appear: right after a game's result shows, or after a finished lesson. */
export type SurveyMoment = 'game' | 'lesson';

interface SurveyDef {
  description: string;
  active: boolean;
  moment: SurveyMoment;
  /** 2 to 5 fixed answers, in the order shown. Their text lives with the web app's copy. */
  choices: readonly [string, string, ...string[]];
  /** Share of rooms asked, 0 to 1. */
  sample: number;
  /** Ask only rooms in this variant of an experiment. */
  variant?: { [E in ExperimentId]: { experiment: E; variant: VariantOf<E> } }[ExperimentId];
}

export const SURVEYS = {
  gameFeel: {
    description: 'How a finished game felt, to spot confusing or slow games.',
    active: true,
    moment: 'game',
    choices: ['great', 'ok', 'confusing', 'slow'],
    sample: 0.2,
  },
} as const satisfies Record<string, SurveyDef>;

export type SurveyId = keyof typeof SURVEYS;
export type SurveyChoice<S extends SurveyId = SurveyId> = (typeof SURVEYS)[S]['choices'][number];

export const SURVEY_IDS = Object.keys(SURVEYS) as SurveyId[];

/** One survey per device in this window. */
export const SURVEY_GAP_MS = 7 * 24 * 3600 * 1000;

/** What a room gets: its experiment variants and the surveys it may be asked. */
export interface RoomExperiments {
  variants: ExperimentVariants;
  surveys: SurveyId[];
}

/**
 * FNV-1a with murmur3's finalizer: stable and well spread over 32 bits. Plain FNV-1a leaves the high
 * bits nearly the same for keys that differ only at the end (`w:Room1`, `w:Room2`), which skews draws.
 * Changing it reshuffles every room, so it stays as it is.
 */
function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/** A stable number in [0, 1) for this salt and room. */
export const roomDraw = (salt: string, roomKey: string): number => hash32(`${salt}\u0000${roomKey}`) / 2 ** 32;

/** The variant a room gets in one experiment; `control` while it's off. */
export function variantFor<E extends ExperimentId>(id: E, roomKey: string): VariantOf<E> {
  const experiment: ExperimentDef = EXPERIMENTS[id];
  return (experiment.active ? drawVariant(`exp:${id}`, experiment, roomKey) : experiment.control) as VariantOf<E>;
}

/** A room's variant by weight, from a stable draw salted per experiment. */
export function drawVariant(salt: string, experiment: ExperimentDef, roomKey: string): string {
  const entries = Object.entries(experiment.variants).filter(([, weight]) => weight > 0);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let at = roomDraw(salt, roomKey) * total;
  for (const [variant, weight] of entries) {
    at -= weight;
    if (at < 0) return variant;
  }
  return experiment.control;
}

/**
 * Everything a room gets, from its room id (`roomIdOf`): a Discord Activity instance or a website
 * room. Rooms closed and opened again with the same key get the same answer.
 */
export function assignRoom(roomKey: string): RoomExperiments {
  const variants: Record<string, string> = {};
  for (const id of EXPERIMENT_IDS) if (EXPERIMENTS[id].active) variants[id] = variantFor(id, roomKey);
  const surveys = SURVEY_IDS.filter((id) => {
    const survey: SurveyDef = SURVEYS[id];
    if (!survey.active || roomDraw(`survey:${id}`, roomKey) >= survey.sample) return false;
    return !survey.variant || variants[survey.variant.experiment] === survey.variant.variant;
  });
  return { variants: variants as ExperimentVariants, surveys };
}
