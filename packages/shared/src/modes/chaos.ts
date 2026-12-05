import type { chaos } from '@rok/rules';
import { z } from 'zod';
import type { GameReplay } from '../games';
import type { PublicUser } from '../users';
import { standardConfigSchema } from './standard';

/**
 * Chaos: experimental games on Rok's own rules engine (`chaos` in @rok/rules). Two session modes:
 * `chaos` is a Duel (white and black on 8x8), `chaosffa` a Free-for-all for 3 or 4 on the cross
 * board. Winner stays is a room-level queue of Duels (the `chaosQueue` room section).
 *
 * Engine types come in as types only; this file adds no runtime dependency on the engine.
 */

export type ChaosMutators = chaos.ChaosMutators;
export type ChaosVariant = chaos.ChaosVariant;
export type ChaosArmy = chaos.ArmyId;
export type ChaosPieceKind = chaos.PieceKind;

/** Rule roulette, in the engine's order. */
export const CHAOS_VARIANTS = [
  'standard',
  'koth',
  'threeCheck',
  'atomic',
  'antichess',
  'crazyhouse',
  'horde',
  'chess960',
] as const satisfies readonly ChaosVariant[];

/** The cross board plays only these. */
export const CHAOS_FFA_VARIANTS = ['standard', 'atomic'] as const satisfies readonly ChaosVariant[];

/** Variants whose armies are fixed, so Draft is off. */
export const CHAOS_NO_DRAFT_VARIANTS: readonly ChaosVariant[] = ['antichess', 'horde', 'crazyhouse'];

export const CHAOS_VARIANT_NAMES: Readonly<Record<ChaosVariant, string>> = {
  standard: 'Standard',
  koth: 'King of the Hill',
  threeCheck: 'Three-check',
  atomic: 'Atomic',
  antichess: 'Antichess',
  crazyhouse: 'Crazyhouse',
  horde: 'Horde',
  chess960: 'Chess960',
};

/** Duel default: 10 minutes, no increment. */
export const CHAOS_DEFAULT_TIME = { initialMs: 10 * 60_000, incrementMs: 0 } as const;

/** Free-for-all: each move has this long; then a random legal move is played. */
export const CHAOS_FFA_MOVE_MS = 30_000;

/** Free-for-all seats (army ids, clockwise from the bottom). With 3 players one stays empty. */
export const CHAOS_FFA_SEATS = ['red', 'blue', 'yellow', 'green'] as const satisfies readonly ChaosArmy[];

/** Winner stays: the next duel starts this long after the last one ended (or the line filled). */
export const CHAOS_QUEUE_COUNTDOWN_MS = 10_000;

const DRAFT_CLASH = 'Draft does not mix with Antichess, Horde or Crazyhouse.';

const mutatorsOf = <V extends readonly [ChaosVariant, ...ChaosVariant[]]>(variants: V) =>
  z
    .object({ variant: z.enum(variants), guests: z.boolean(), fog: z.boolean(), draft: z.boolean() })
    .refine((m) => !(m.draft && CHAOS_NO_DRAFT_VARIANTS.includes(m.variant)), { message: DRAFT_CLASH });

export const chaosMutatorsSchema = mutatorsOf(CHAOS_VARIANTS);
export const chaosFfaMutatorsSchema = mutatorsOf(CHAOS_FFA_VARIANTS);

/** Duel settings. `mutators: 'roll'` rolls the dice on the server when the game starts. */
export const chaosConfigSchema = z.object({
  mutators: z.union([chaosMutatorsSchema, z.literal('roll')]),
  /** Null for an untimed game. */
  timeControl: standardConfigSchema.shape.timeControl.default(CHAOS_DEFAULT_TIME),
  /** The challenger's (or first player's) color. */
  color: z.enum(['white', 'black', 'random']).default('random'),
  /** Set by the Winner stays queue for its duels: the line decides who plays next, so there's no rematch. */
  winnerStays: z.boolean().optional(),
});
export type ChaosConfig = z.infer<typeof chaosConfigSchema>;

/** Free-for-all settings: Standard or Atomic, plus Guests, Fog and Draft. Moves are timed by CHAOS_FFA_MOVE_MS. */
export const chaosFfaConfigSchema = z.object({
  mutators: z.union([chaosFfaMutatorsSchema, z.literal('roll')]),
});
export type ChaosFfaConfig = z.infer<typeof chaosFfaConfigSchema>;

const pieceCount = z.number().int().min(0).max(15).optional();

/** Draft: how many of each piece to buy (the king is free and never listed). */
export const chaosPurchaseSchema = z.strictObject({
  q: pieceCount,
  r: pieceCount,
  b: pieceCount,
  n: pieceCount,
  p: pieceCount,
  a: pieceCount,
  c: pieceCount,
  w: pieceCount,
  m: pieceCount,
  d: pieceCount,
});

/** Draft: where each piece stands, in the army's own frame (lane 0..7 to its right, depth 0 back rank or 1). */
export const chaosPlacementSchema = z
  .array(
    z.object({
      lane: z.number().int().min(0).max(7),
      depth: z.number().int().min(0).max(1),
      kind: z.enum(['p', 'n', 'b', 'r', 'q', 'k', 'a', 'c', 'w', 'm', 'd']),
    }),
  )
  .max(16);

const moveCommand = z.object({
  type: z.literal('move'),
  /** An engine move id from the view's `board.moves` (`e2e4`, `e7e8q`, `N@f3`, `e1h1`, `c3e5g7`). */
  id: z.string().min(3).max(60),
  /** Moves played when it was made; a stale ply is rejected. */
  ply: z.number().int().min(0),
});

/** Draft commands. Changing your army takes back your ready. */
const draftCommands = [
  /** Replaces what you buy. A placement that no longer matches is dropped (you get auto-placed). */
  z.object({ type: z.literal('buy'), purchase: chaosPurchaseSchema }),
  /** Your arrangement of exactly what you bought, plus your king. Null: place it for me at the end. Not in Chess960 (shuffled). */
  z.object({ type: z.literal('place'), placement: chaosPlacementSchema.nullable() }),
  /** Ready locks nothing; the game starts as soon as every army is ready (or the draft time runs out). */
  z.object({ type: z.literal('ready'), ready: z.boolean() }),
] as const;

export const chaosCommandSchema = z.discriminatedUnion('type', [
  moveCommand,
  z.object({ type: z.literal('resign') }),
  /** Ends the game without a result; during the draft and until both sides have moved. */
  z.object({ type: z.literal('abort') }),
  /** Like Classic: offering while they offer agrees; answers name the offer (`drawOfferId`). */
  z.object({ type: z.literal('draw'), action: z.enum(['offer', 'accept', 'decline']), offerId: z.number().int().min(1).optional() }),
  ...draftCommands,
]);
export type ChaosCommand = z.infer<typeof chaosCommandSchema>;

export const chaosFfaCommandSchema = z.discriminatedUnion('type', [
  moveCommand,
  /** Knocks your army out: your pieces turn to grey stones. */
  z.object({ type: z.literal('resign') }),
  ...draftCommands,
]);
export type ChaosFfaCommand = z.infer<typeof chaosFfaCommandSchema>;

export interface ChaosDraftArmyView {
  army: ChaosArmy;
  ready: boolean;
  /** Another player's draft is secret until the game starts. */
  hidden: boolean;
  /** Null when hidden. */
  purchase: chaos.Purchase | null;
  /** The arrangement so far; null when hidden or not placed (auto-placed when the draft ends). */
  placement: chaos.Placed[] | null;
}

export interface ChaosDraftView {
  /** Server time the draft ends; unready armies are then auto-completed and auto-placed. */
  deadlineAt: number;
  /** Points to spend (39). */
  budget: number;
  /** Kinds on sale. */
  pool: ChaosPieceKind[];
  /** 'shuffled' in Chess960: you only buy, the server shuffles your back rank. */
  placement: 'free' | 'shuffled';
  /** Every army in turn order. Players see their own; spectators see all. */
  armies: ChaosDraftArmyView[];
}

/** One played move. Under fog other armies' moves read `?` until the game ends. */
export interface ChaosMoveEntry {
  army: ChaosArmy;
  san: string;
  /** Played for the army: the Free-for-all move timer ran out (a random move). */
  auto: boolean;
}

interface ChaosViewCommon {
  /** The rolled-out engine config: mutators, seated armies, guest swaps, Chess960 number. */
  config: chaos.ChaosConfig;
  /** The mutators came from "Roll the dice". */
  rolled: boolean;
  /** e.g. "Atomic + Fog" (see chaosLabel). */
  label: string;
  /** The viewer's army; null for spectators. */
  you: ChaosArmy | null;
  phase: 'draft' | 'play' | 'over';
  /** Set during the draft phase only. */
  draft: ChaosDraftView | null;
  /** The engine's per-viewer view (fog applied); null during the draft. */
  board: chaos.ChaosView | null;
  moves: ChaosMoveEntry[];
  /** Moves played so far; send it with a move. */
  ply: number;
  outcome: chaos.ChaosOutcome | null;
}

export interface ChaosDuelView extends ChaosViewCommon {
  drawOffer: 'white' | 'black' | null;
  drawOfferId: number | null;
  /** Abort is allowed during the draft and until both sides have moved. */
  canAbort: boolean;
}

export interface ChaosFfaView extends ChaosViewCommon {
  /** Server time the current move runs out (a random move is played then); null during the draft and after the game. */
  deadlineAt: number | null;
}

/** "Atomic + Fog", "Guests + Draft", "Standard". */
export function chaosLabel(mutators: ChaosMutators): string {
  const parts = [
    ...(mutators.variant === 'standard' ? [] : [CHAOS_VARIANT_NAMES[mutators.variant]]),
    ...(mutators.guests ? ['Guests'] : []),
    ...(mutators.fog ? ['Fog'] : []),
    ...(mutators.draft ? ['Draft'] : []),
  ];
  return parts.length > 0 ? parts.join(' + ') : 'Standard';
}

/**
 * Session result reasons of Chaos games that Classic doesn't have, as text after "White wins".
 * Shared reasons (checkmate, stalemate, resign, timeout, agreement, abandoned, aborted, threefold,
 * fifty-move, insufficient) mean the same as in Classic.
 */
export const CHAOS_REASONS: Readonly<Record<string, string>> = {
  'king-captured': 'by taking the king',
  explosion: 'by blowing up the king',
  'king-of-the-hill': 'by reaching the hill',
  'three-checks': 'with three checks',
  'lost-every-piece': 'by losing every piece',
  'horde-captured': 'by taking every pawn',
  'last-standing': 'as the last king standing',
};

/** Winner stays settings, used for every duel of the queue. */
export const chaosQueueSetupSchema = z.object({
  mutators: chaosConfigSchema.shape.mutators,
  timeControl: chaosConfigSchema.shape.timeControl,
});
export type ChaosQueueSetup = z.infer<typeof chaosQueueSetupSchema>;

/** Winner stays in one room: the line, the duel being played and the next one. */
export interface ChaosQueueView {
  setup: ChaosQueueSetup;
  /** Everyone in line, in order. While a duel is on, its players still in line come first. */
  line: PublicUser[];
  /** The duel being played now. */
  game: { sessionId: string; players: PublicUser[] } | null;
  /** The next duel starts at `startsAt`, unless one of them leaves the line. */
  next: { players: PublicUser[]; startsAt: number } | null;
  /** Wins in a row by the player who stayed. */
  streak: { user: PublicUser; wins: number } | null;
  /** Why the last duel couldn't start, until one does. */
  notice: string | null;
}

/**
 * What a Chaos game's replay starts from: the exact engine config and every army as drafted (null
 * without Draft), so `chaos.newGame(config, placements)` rebuilds the first position.
 */
export interface ChaosReplayStart {
  config: chaos.ChaosConfig;
  placements: Partial<Record<ChaosArmy, chaos.Placed[]>> | null;
}

/** Version 1: `by` is the army, `move` the engine move id (`e2e4`, `N@f3`, `e1h1`). */
export type ChaosReplay = GameReplay<ChaosReplayStart, string>;

declare module '../games' {
  interface ModeReplays {
    chaos: ChaosReplay;
    chaosffa: ChaosReplay;
  }
}

declare module '../sessions' {
  interface ModeConfigs {
    chaos: ChaosConfig;
    chaosffa: ChaosFfaConfig;
  }
  interface ModeCommands {
    chaos: ChaosCommand;
    chaosffa: ChaosFfaCommand;
  }
  interface ModeViews {
    chaos: ChaosDuelView;
    chaosffa: ChaosFfaView;
  }
}

declare module '../rooms' {
  interface RoomSections {
    /** Winner stays; null when nobody is in line and no duel is on. */
    chaosQueue: ChaosQueueView | null;
  }
}
