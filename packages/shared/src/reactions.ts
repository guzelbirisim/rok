import { z } from 'zod';
import type { StickerPackId } from './cosmetics';

/**
 * Reactions in a live game: players and spectators throw quick emotes and stickers that everyone watching
 * that game sees for a moment. Ephemeral (never stored) and free of text. The sender can drop one on a spot
 * of the board; the server hides a spectator's spot from the players (`placeFor`), so a spectator can never
 * point at a square for them.
 */

/** Every emote, in the order the picker shows them. */
export const REACTION_EMOTES = ['tomato', 'clap', 'laugh', 'wow', 'fire', 'heart', 'gg', 'crown'] as const;
export type ReactionEmote = (typeof REACTION_EMOTES)[number];

/**
 * Every sticker and its pack (a cosmetic, `cosmetics.ts`), in the order the picker shows them. Ids are sent and
 * counted, so never rename one.
 */
export const STICKERS = {
  gg: 'rokStickers',
  wow: 'rokStickers',
  laughing: 'rokStickers',
  crying: 'rokStickers',
  thinking: 'rokStickers',
  oops: 'rokStickers',
  brilliant: 'chessStickers',
  blunder: 'chessStickers',
  check: 'chessStickers',
  mate: 'chessStickers',
  party: 'partyStickers',
  love: 'partyStickers',
  angry: 'partyStickers',
  sleepy: 'partyStickers',
} as const satisfies Record<string, StickerPackId>;
export type StickerId = keyof typeof STICKERS;
export const STICKER_IDS = Object.keys(STICKERS) as [StickerId, ...StickerId[]];

/**
 * Per sender, across games: a burst of 3, then one every 1.5 s, and never more than 20 a minute. Stickers
 * count like emotes. The server allows `graceMs` of slack, because network jitter can bunch up reactions the
 * sender's own limiter spaced out correctly.
 */
export const REACTION_LIMITS = { burst: 3, refillMs: 1500, perMinute: 20, graceMs: 300 } as const;
const MINUTE_MS = 60_000;

const unit = z.number().min(0).max(1);

/**
 * Where the sender dropped a reaction, in the board's own frame: from White's side on an 8x8 board (Red's in
 * 4 Player Chess), x from the left edge and y from the top edge, 0 to 1. `on: 'board'` lands on that spot;
 * `on: 'frame'` was dropped off the board and shows on the frame at the nearest point. Each screen turns it
 * into its own orientation.
 */
export const reactionPlaceSchema = z.strictObject({ on: z.enum(['board', 'frame']), x: unit, y: unit });
export type ReactionPlace = z.infer<typeof reactionPlaceSchema>;

const sendBase = {
  sessionId: z.string().min(1).max(32),
  /** Left out: a quick throw, each screen picks a spot on the frame. */
  place: reactionPlaceSchema.optional(),
};

export const sendReactionSchema = z.union([
  z.strictObject({ ...sendBase, emote: z.enum(REACTION_EMOTES) }),
  z.strictObject({ ...sendBase, sticker: z.enum(STICKER_IDS) }),
]);
export type SendReaction = z.infer<typeof sendReactionSchema>;

/** What a reaction shows: an emote or a sticker. */
export type ReactionArt = { emote: ReactionEmote; sticker?: undefined } | { sticker: StickerId; emote?: undefined };

/** One reaction as a watcher receives it. */
export type ReactionView = ReactionArt & {
  /** Unique per reaction (React key). */
  id: string;
  /** The sender's display name, shown small beside the emote. */
  name: string;
  /** The sender's seat in this game; null for a spectator. */
  seatId: string | null;
  /** True on the sender's own screens. */
  mine: boolean;
  /** Where it was dropped; null: anywhere on the frame (a quick throw, or a spectator's spot as a player sees it). */
  place: ReactionPlace | null;
};

/**
 * The spot one watcher gets. A spectator's spot reaches only the spectators (the sender included): players get
 * none, so the reaction lands somewhere on the frame and can't point at a square for them.
 */
export function placeFor(place: ReactionPlace | null, fromSpectator: boolean, viewerPlays: boolean): ReactionPlace | null {
  return fromSpectator && viewerPlays ? null : place;
}

/** A sender's rate limit: tokens left (fractional while refilling), when it was counted, and sends in the last minute. */
export interface ReactionBudget {
  tokens: number;
  at: number;
  recent: number[];
}

export const freshReactionBudget = (now: number): ReactionBudget => ({ tokens: REACTION_LIMITS.burst, at: now, recent: [] });

function refilled(budget: ReactionBudget, now: number): ReactionBudget {
  const elapsed = Math.max(0, now - budget.at);
  return {
    tokens: Math.min(REACTION_LIMITS.burst, budget.tokens + elapsed / REACTION_LIMITS.refillMs),
    at: Math.max(now, budget.at),
    recent: budget.recent.filter((t) => now - t < MINUTE_MS),
  };
}

/** Milliseconds until the next reaction may go out (0: now). */
export function reactionWaitMs(budget: ReactionBudget, now: number): number {
  const b = refilled(budget, now);
  const forToken = b.tokens >= 1 ? 0 : Math.ceil((1 - b.tokens) * REACTION_LIMITS.refillMs);
  const oldest = b.recent[b.recent.length - REACTION_LIMITS.perMinute];
  const forMinute = oldest === undefined ? 0 : oldest + MINUTE_MS - now;
  return Math.max(forToken, forMinute);
}

/** The budget after one more reaction at `now`, or null when it has to wait longer than `graceMs`. */
export function spendReaction(budget: ReactionBudget, now: number, graceMs = 0): ReactionBudget | null {
  if (reactionWaitMs(budget, now) > graceMs) return null;
  const b = refilled(budget, now);
  return { tokens: b.tokens - 1, at: b.at, recent: [...b.recent, now].slice(-REACTION_LIMITS.perMinute) };
}
