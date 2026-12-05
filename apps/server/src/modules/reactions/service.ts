import {
  freshReactionBudget,
  type PublicUser,
  placeFor,
  REACTION_LIMITS,
  type ReactionBudget,
  type ReactionView,
  type SendReaction,
  STICKERS,
  type StickerPackId,
  spendReaction,
} from '@rok/shared';
import { UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import type { TimeSource } from '../../sessions/time';

declare module '../../platform/events' {
  interface AppEvents {
    /** Someone watching a game sent a reaction to everyone else watching it (with the spot as the sender dropped it). */
    'reaction.sent': { sessionId: string; senderId: string; reaction: Omit<ReactionView, 'mine'> };
  }
}

export interface ReactionServiceDeps {
  events: EventBus;
  time: TimeSource;
  /** The sender's seat in the session (null: watching); throws when the session is gone. */
  seatOf(sessionId: string, user: PublicUser): string | null;
  /** Whether the user owns a sticker pack. */
  ownsPack(userId: string, pack: StickerPackId): boolean;
}

/** Budgets idle this long are full again, so they can be forgotten. */
const IDLE_BUDGET_MS = 60_000;

/**
 * Relays reactions (emotes and stickers) to the people watching a game. Nothing is stored: a reaction lives
 * only as long as it takes to reach the open feeds. Only someone with the game's feed open may send, a sticker
 * needs its pack, and each sender is rate limited (`REACTION_LIMITS`) across every game, stickers included.
 * A spectator's spot is cut out per watcher: the players never receive it (`placeFor`).
 */
export class ReactionService {
  private readonly events: EventBus;
  private readonly time: TimeSource;
  private readonly seatOf: ReactionServiceDeps['seatOf'];
  private readonly ownsPack: ReactionServiceDeps['ownsPack'];
  private readonly budgets = new Map<string, ReactionBudget>();
  /** sessionId → userId → open feeds. */
  private readonly watchers = new Map<string, Map<string, number>>();
  private lastId = 0;

  constructor(deps: ReactionServiceDeps) {
    this.events = deps.events;
    this.time = deps.time;
    this.seatOf = deps.seatOf;
    this.ownsPack = deps.ownsPack;
  }

  /** Reactions sent in `sessionId` from now on, until `signal` aborts. Holding this lets the user send. */
  async *watch(sessionId: string, user: PublicUser, signal: AbortSignal | undefined): AsyncGenerator<ReactionView> {
    // Listening starts here, before the caller can send anything.
    const sent = this.events.stream('reaction.sent', signal, (e) => e.sessionId === sessionId);
    const leave = this.enter(sessionId, user.id);
    try {
      for await (const { senderId, reaction } of sent) {
        const mine = senderId === user.id;
        // Only a spectator's spot needs the watcher's seat, looked up as it arrives (it's rare, and seats can change).
        const fromSpectator = reaction.place !== null && reaction.seatId === null && !mine;
        const place = fromSpectator ? placeFor(reaction.place, true, this.seatOf(sessionId, user) !== null) : reaction.place;
        yield { ...reaction, place, mine } as ReactionView;
      }
    } finally {
      leave();
    }
  }

  send(user: PublicUser, input: SendReaction): void {
    const { sessionId } = input;
    if (!this.watchers.get(sessionId)?.has(user.id)) throw new UserError('FORBIDDEN', /*i18n*/ 'Open the game to send reactions');
    if ('sticker' in input && !this.ownsPack(user.id, STICKERS[input.sticker]))
      throw new UserError('FORBIDDEN', /*i18n*/ 'That one is still locked.');
    const now = this.time.now();
    const budget = spendReaction(this.budgets.get(user.id) ?? freshReactionBudget(now), now, REACTION_LIMITS.graceMs);
    if (!budget) throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'Easy there! Wait a moment before the next one.');
    const seatId = this.seatOf(sessionId, user);
    this.forgetIdle(now);
    this.budgets.set(user.id, budget);
    this.lastId += 1;
    this.events.emit('reaction.sent', {
      sessionId,
      senderId: user.id,
      reaction: {
        id: `${now.toString(36)}-${this.lastId.toString(36)}`,
        ...('sticker' in input ? { sticker: input.sticker } : { emote: input.emote }),
        name: user.name,
        seatId,
        place: input.place ?? null,
      },
    });
  }

  private enter(sessionId: string, userId: string): () => void {
    let counts = this.watchers.get(sessionId);
    if (!counts) {
      counts = new Map();
      this.watchers.set(sessionId, counts);
    }
    counts.set(userId, (counts.get(userId) ?? 0) + 1);
    let left = false;
    return () => {
      if (left) return;
      left = true;
      const current = this.watchers.get(sessionId);
      const n = (current?.get(userId) ?? 1) - 1;
      if (n > 0) current?.set(userId, n);
      else current?.delete(userId);
      if (current?.size === 0) this.watchers.delete(sessionId);
    };
  }

  private forgetIdle(now: number): void {
    for (const [userId, budget] of this.budgets) if (now - budget.at > IDLE_BUDGET_MS) this.budgets.delete(userId);
  }
}
