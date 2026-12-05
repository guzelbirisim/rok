import { z } from 'zod';

/**
 * Emoji reactions in a live game: players and spectators throw quick emotes that everyone watching
 * that game sees for a moment. Ephemeral (never stored) and free of text. A reaction carries no
 * position: each screen picks its own random spot on the board's edge, so a reaction can never
 * point at a square or a piece.
 */

/** Every emote, in the order the picker shows them. */
export const REACTION_EMOTES = ['tomato', 'clap', 'laugh', 'wow', 'fire', 'heart', 'gg', 'crown'] as const;
export type ReactionEmote = (typeof REACTION_EMOTES)[number];

/**
 * Per sender, across games: a burst of 3, then one every 1.5 s, and never more than 20 a minute.
 * The server allows `graceMs` of slack, because network jitter can bunch up reactions the sender's
 * own limiter spaced out correctly.
 */
export const REACTION_LIMITS = { burst: 3, refillMs: 1500, perMinute: 20, graceMs: 300 } as const;
const MINUTE_MS = 60_000;

export const sendReactionSchema = z.strictObject({
  sessionId: z.string().min(1).max(32),
  emote: z.enum(REACTION_EMOTES),
});
export type SendReaction = z.infer<typeof sendReactionSchema>;

/** One reaction as a watcher receives it. */
export interface ReactionView {
  /** Unique per reaction (React key). */
  id: string;
  emote: ReactionEmote;
  /** The sender's display name, shown small beside the emote. */
  name: string;
  /** The sender's seat in this game; null for a spectator. */
  seatId: string | null;
  /** True on the sender's own screens. */
  mine: boolean;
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
