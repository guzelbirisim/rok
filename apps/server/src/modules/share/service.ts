import type { PublicUser, ShareGameMomentInput } from '@rok/shared';
import { TRPCError } from '@trpc/server';
import { type DiscordApi, shareMomentUrl } from '../../platform/discord';
import type { GamesService } from '../games/service';
import { boardPng } from './board-image';

/** One picture share per user per this long. */
export const POST_COOLDOWN_MS = 10_000;
const PNG_CACHE_SIZE = 200;

export interface ShareServiceDeps {
  publicUrl: string;
  games: GamesService;
  discord: DiscordApi;
  now?: () => number;
}

/** Board images of stored games, also as pictures for Discord's share dialog. */
export class ShareService {
  private readonly publicUrl: string;
  private readonly games: GamesService;
  private readonly discord: DiscordApi;
  private readonly now: () => number;
  /** Stored games never change, so each image is rendered once (small LRU). */
  private readonly pngCache = new Map<string, Buffer>();
  private readonly lastPostAt = new Map<string, number>();

  constructor(deps: ShareServiceDeps) {
    this.publicUrl = deps.publicUrl.replace(/\/+$/, '');
    this.games = deps.games;
    this.discord = deps.discord;
    this.now = deps.now ?? (() => Date.now());
  }

  get origin(): string {
    return this.publicUrl;
  }

  /** PNG of the game's final position, from Black's side when `flip`. Null for unknown games and Chaos games (no chess.js board). */
  async gameImage(id: string, flip: boolean): Promise<Buffer | null> {
    const key = `${id}:${flip ? 'b' : 'w'}`;
    const cached = this.pngCache.get(key);
    if (cached) {
      this.pngCache.delete(key);
      this.pngCache.set(key, cached);
      return cached;
    }
    const game = this.games.get(id);
    if (!game || game.meta?.chaos) return null;
    const png = await boardPng({ initialFen: game.initialFen, moves: game.moves, orientation: flip ? 'black' : 'white' });
    this.pngCache.set(key, png);
    if (this.pngCache.size > PNG_CACHE_SIZE) this.pngCache.delete(this.pngCache.keys().next().value!);
    return png;
  }

  /**
   * The game's board picture uploaded for Discord's share dialog with the player's own access token;
   * the player then picks the chats it goes to. Returns its Discord CDN URL.
   */
  async gameMoment(me: PublicUser, { gameId, accessToken }: ShareGameMomentInput): Promise<{ mediaUrl: string }> {
    const game = this.games.get(gameId);
    if (!game) throw new TRPCError({ code: 'NOT_FOUND', message: 'Game not found' });
    if (game.meta?.chaos)
      throw new TRPCError({ code: 'BAD_REQUEST', message: "Chaos games can't be shared as a picture yet. Share the link instead." });
    this.takePostSlot(me.id);
    const png = (await this.gameImage(game.id, false))!;
    return { mediaUrl: await shareMomentUrl(this.discord, accessToken, png, 'rok-game.png') };
  }

  private takePostSlot(userId: string): void {
    const now = this.now();
    for (const [id, at] of this.lastPostAt) if (now - at >= POST_COOLDOWN_MS) this.lastPostAt.delete(id);
    if (this.lastPostAt.has(userId))
      throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'You just shared a game. Try again in a few seconds.' });
    this.lastPostAt.set(userId, now);
  }
}
