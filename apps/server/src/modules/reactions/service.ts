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
  spotGuarded,
} from '@rok/shared';
import { UserError } from '../../i18n';
import type { EventBus } from '../../platform/events';
import type { TimeSource } from '../../sessions/time';

declare module '../../platform/events' {
  interface AppEvents {
    /**
     * Someone watching a game sent a reaction to everyone else watching it (with the spot as the sender dropped
     * it). `guarded`: the spot is kept from the other players (`spotGuarded`).
     */
    'reaction.sent': { sessionId: string; senderId: string; guarded: boolean; reaction: Omit<ReactionView, 'mine'> };
  }
}

/** A user's place in a session: their seat (null: watching), how many people play it, and its room. */
export interface Seating {
  seatId: string | null;
  players: number;
  roomId: string | null;
}

export interface ReactionServiceDeps {
  events: EventBus;
  time: TimeSource;
  /** The user's place in the session; throws when the session is gone. */
  seating(sessionId: string, user: PublicUser): Seating;
  /** Whether the user is in the room right now. */
  inRoom(roomId: string, userId: string): boolean;
  /** Whether the user owns a sticker pack. */
  ownsPack(userId: string, pack: StickerPackId): boolean;
}

/** Budgets idle this long are full again, so they can be forgotten. */
const IDLE_BUDGET_MS = 60_000;

/**
 * Relays reactions (emotes and stickers) to the people watching a game. Nothing is stored: a reaction lives
 * only as long as it takes to reach the open feeds. Only the game's players and people in its room may watch,
 * only someone with the feed open may send, a sticker needs its pack, and each sender is rate limited
 * (`REACTION_LIMITS`) across every game, stickers included. A guarded spot is cut out per watcher: the other
 * players never receive it (`spotGuarded`, `placeFor`).
 */
export class ReactionService {
  private readonly events: EventBus;
  private readonly time: TimeSource;
  private readonly seating: ReactionServiceDeps['seating'];
  private readonly inRoom: ReactionServiceDeps['inRoom'];
  private readonly ownsPack: ReactionServiceDeps['ownsPack'];
  private readonly budgets = new Map<string, ReactionBudget>();
  /** sessionId → userId → open feeds. */
  private readonly watchers = new Map<string, Map<string, number>>();
  private lastId = 0;

  constructor(deps: ReactionServiceDeps) {
    this.events = deps.events;
    this.time = deps.time;
    this.seating = deps.seating;
    this.inRoom = deps.inRoom;
    this.ownsPack = deps.ownsPack;
  }

  /**
   * Reactions sent in `sessionId` from now on, until `signal` aborts. Holding this lets the user send.
   * Only for the game's players and people in its room: anyone else could throw things into any game by id.
   */
  async *watch(sessionId: string, user: PublicUser, signal: AbortSignal | undefined): AsyncGenerator<ReactionView> {
    this.assertMayReact(sessionId, user);
    // Listening starts here, before the caller can send anything.
    const sent = this.events.stream('reaction.sent', signal, (e) => e.sessionId === sessionId);
    const leave = this.enter(sessionId, user.id);
    try {
      for await (const { senderId, guarded, reaction } of sent) {
        const mine = senderId === user.id;
        // Only a guarded spot needs the watcher's seat, looked up as it arrives (it's rare, and seats can change).
        const hide = guarded && reaction.place !== null && !mine;
        const place = hide ? placeFor(reaction.place, true, this.seating(sessionId, user).seatId !== null) : reaction.place;
        yield { ...reaction, place, mine } as ReactionView;
      }
    } finally {
      leave();
    }
  }

  send(user: PublicUser, input: SendReaction): void {
    const { sessionId } = input;
    // Checked again: someone may have left the room with the game still open.
    const seating = this.assertMayReact(sessionId, user);
    if (!this.watchers.get(sessionId)?.has(user.id)) throw new UserError('FORBIDDEN', /*i18n*/ 'Open the game to send reactions');
    if ('sticker' in input && !this.ownsPack(user.id, STICKERS[input.sticker]))
      throw new UserError('FORBIDDEN', /*i18n*/ 'That one is still locked.');
    const now = this.time.now();
    const budget = spendReaction(this.budgets.get(user.id) ?? freshReactionBudget(now), now, REACTION_LIMITS.graceMs);
    if (!budget) throw new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'Easy there! Wait a moment before the next one.');
    const seatId = seating.seatId;
    this.forgetIdle(now);
    this.budgets.set(user.id, budget);
    this.lastId += 1;
    this.events.emit('reaction.sent', {
      sessionId,
      senderId: user.id,
      guarded: spotGuarded(seatId !== null, seating.players),
      reaction: {
        id: `${now.toString(36)}-${this.lastId.toString(36)}`,
        ...('sticker' in input ? { sticker: input.sticker } : { emote: input.emote }),
        name: user.name,
        seatId,
        place: input.place ?? null,
      },
    });
  }

  private assertMayReact(sessionId: string, user: PublicUser): Seating {
    const seating = this.seating(sessionId, user);
    if (seating.seatId === null && !(seating.roomId !== null && this.inRoom(seating.roomId, user.id))) {
      throw new UserError('FORBIDDEN', /*i18n*/ 'Only the players and people in the room can react here.');
    }
    return seating;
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
