import {
  type GameRecord,
  gamePath,
  gameTitle,
  movesText,
  type PublicUser,
  resultText,
  roomIdOf,
  type SharePostGameInput,
} from '@rok/shared';
import { TRPCError } from '@trpc/server';
import { type DiscordApi, DiscordApiError } from '../../platform/discord';
import type { RoomService } from '../../platform/rooms';
import type { GamesService } from '../games/service';
import { boardPng } from './board-image';

export const POST_COOLDOWN_MS = 10_000;
const PNG_CACHE_SIZE = 200;
const BOT_MISSING = "The Rok bot can't post in this server. Ask a server admin to add the bot and let it send messages in this channel.";

export interface ShareServiceDeps {
  publicUrl: string;
  games: GamesService;
  rooms: RoomService;
  discord: DiscordApi;
  now?: () => number;
}

/** Board images of stored games and posting them into Discord channels. */
export class ShareService {
  private readonly publicUrl: string;
  private readonly games: GamesService;
  private readonly rooms: RoomService;
  private readonly discord: DiscordApi;
  private readonly now: () => number;
  /** Stored games never change, so each image is rendered once (small LRU). */
  private readonly pngCache = new Map<string, Buffer>();
  private readonly lastPostAt = new Map<string, number>();

  constructor(deps: ShareServiceDeps) {
    this.publicUrl = deps.publicUrl.replace(/\/+$/, '');
    this.games = deps.games;
    this.rooms = deps.rooms;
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

  /** The bot posts the game, with its board image, into the Discord channel of a room the user is in. */
  async postGame(me: PublicUser, input: SharePostGameInput): Promise<void> {
    const roomId = roomIdOf(input.room);
    const room = this.rooms.roomsOfUser(me.id).find((r) => r.id === roomId);
    if (input.room.kind !== 'discord' || !room?.channelId) {
      throw new TRPCError({ code: 'FORBIDDEN', message: 'Open Rok in a Discord channel to post games there.' });
    }
    if (!room.guildId)
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'The bot can only post in server channels. Use Share to send this game.' });
    const game = this.games.get(input.gameId);
    if (!game) throw new TRPCError({ code: 'NOT_FOUND', message: 'Game not found' });
    if (game.meta?.chaos) throw new TRPCError({ code: 'BAD_REQUEST', message: "Chaos games can't be posted yet. Share the link instead." });
    this.takePostSlot(me.id);

    const png = (await this.gameImage(game.id, false))!;
    const form = new FormData();
    form.set('payload_json', JSON.stringify(this.messagePayload(game, me)));
    form.set('files[0]', new Blob([Uint8Array.from(png)], { type: 'image/png' }), 'board.png');

    let sent: unknown;
    try {
      sent = await this.discord.request(`/channels/${room.channelId}/messages`, { method: 'POST', body: form });
    } catch (err) {
      if (err instanceof DiscordApiError && (err.status === 403 || err.status === 404)) {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: BOT_MISSING, cause: err });
      }
      throw new TRPCError({ code: 'BAD_GATEWAY', message: "Discord didn't accept the post. Try again in a moment.", cause: err });
    }
    // null means Discord answered 404: the bot can't see this channel.
    if (sent === null) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: BOT_MISSING });
  }

  private takePostSlot(userId: string): void {
    const now = this.now();
    for (const [id, at] of this.lastPostAt) if (now - at >= POST_COOLDOWN_MS) this.lastPostAt.delete(id);
    if (this.lastPostAt.has(userId))
      throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'You just posted a game. Try again in a few seconds.' });
    this.lastPostAt.set(userId, now);
  }

  private messagePayload(game: GameRecord, me: PublicUser) {
    const url = this.publicUrl + gamePath(game.id);
    // Discord rejects link buttons and embed urls that are not https.
    const linkable = this.publicUrl.startsWith('https://');
    return {
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: gameTitle(game),
          ...(linkable ? { url } : {}),
          description: `${resultText(game)}\n${movesText(game.moves.length)}`,
          color: 0x5865f2,
          image: { url: 'attachment://board.png' },
          footer: { text: `Shared by ${me.name}` },
        },
      ],
      attachments: [{ id: 0, filename: 'board.png' }],
      components: linkable ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Replay game', url }] }] : [],
    };
  }
}
