import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { Env } from '../env';
import { UserError } from '../i18n';
import { discordRoute, metrics } from './metrics';

const API = 'https://discord.com/api/v10';

export interface DiscordUser {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
}

/** Checked, since rooms rely on it to decide who's in: a surprise shape is refused, never half-read. */
const activityInstanceSchema = z.object({
  application_id: z.string(),
  instance_id: z.string(),
  launch_id: z.string(),
  location: z.object({ id: z.string(), kind: z.string(), channel_id: z.string(), guild_id: z.string().nullish() }),
  users: z.array(z.string()),
});
export type ActivityInstance = z.infer<typeof activityInstanceSchema>;

/** A Discord server as the bot (`GET /guilds/{id}?with_counts=true`) or its public preview describes it. */
const guildSchema = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.string().nullish(),
  approximate_member_count: z.number().int().nullish(),
  approximate_presence_count: z.number().int().nullish(),
  /** Only on the full guild, not on the preview. */
  preferred_locale: z.string().nullish(),
});
export type DiscordGuild = z.infer<typeof guildSchema>;

/** Channel type of an announcement channel, whose messages other servers can follow. */
export const ANNOUNCEMENT_CHANNEL = 5;

const channelSchema = z.object({ id: z.string(), type: z.number().int() });
export type DiscordChannel = z.infer<typeof channelSchema>;

/** A message the bot posts: text, buttons and embeds (https://discord.com/developers/docs/resources/message#embed-object). */
export interface BotMessage {
  content?: string;
  components?: readonly object[];
  embeds?: readonly { title?: string; url?: string; description?: string; color?: number }[];
}

/** A non-2xx answer from Discord other than 404/204. */
export class DiscordApiError extends Error {
  /** HTTP status Discord answered with, e.g. 403 when the bot lacks access. */
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Auth = { bot: true } | { bearer: string } | null;
type DiscordCredentials = Pick<Env, 'DISCORD_CLIENT_ID' | 'DISCORD_CLIENT_SECRET' | 'DISCORD_BOT_TOKEN'>;

export class DiscordApi {
  private readonly creds: DiscordCredentials;

  constructor(creds: DiscordCredentials) {
    this.creds = creds;
  }

  /** Calls the Discord REST API; waits out up to three 429s using `retry_after`. Returns null for 404 and 204. */
  async request<T>(path: string, init: RequestInit = {}, auth: Auth = { bot: true }): Promise<T | null> {
    const headers = new Headers(init.headers);
    if (auth && 'bot' in auth) headers.set('Authorization', `Bot ${this.creds.DISCORD_BOT_TOKEN}`);
    if (auth && 'bearer' in auth) headers.set('Authorization', `Bearer ${auth.bearer}`);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${API}${path}`, { ...init, headers });
      metrics.discordCall(init.method ?? 'GET', path, res.status);
      if (res.status === 429 && attempt < 3) {
        const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
        // A little jitter, so callers that hit the limit together don't all come back at once.
        await sleep(Math.ceil((body.retry_after ?? 1) * 1000 + Math.random() * 250), undefined, { signal: init.signal ?? undefined });
        continue;
      }
      if (res.status === 404 || res.status === 204) return null;
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        // The route, not the path: webhook paths carry interaction tokens, which stay out of logs.
        const route = discordRoute(path);
        throw new DiscordApiError(res.status, `Discord ${init.method ?? 'GET'} ${route} failed: ${res.status} ${text.slice(0, 300)}`);
      }
      return (await res.json()) as T;
    }
  }

  /** OAuth2 code → access token. `redirectUri` is required for the website flow, omitted for Activities. */
  async exchangeCode(code: string, redirectUri?: string): Promise<{ access_token: string; scope: string }> {
    const body = new URLSearchParams({
      client_id: this.creds.DISCORD_CLIENT_ID,
      client_secret: this.creds.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
    });
    if (redirectUri) body.set('redirect_uri', redirectUri);
    const res = await fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    metrics.discordCall('POST', '/oauth2/token', res.status);
    if (!res.ok) throw new DiscordApiError(res.status, `Discord token exchange failed: ${res.status}`);
    return (await res.json()) as { access_token: string; scope: string };
  }

  async getCurrentUser(accessToken: string): Promise<DiscordUser> {
    const user = await this.request<DiscordUser>('/users/@me', {}, { bearer: accessToken });
    if (!user) throw new DiscordApiError(404, 'Discord user not found');
    return user;
  }

  /** Live Activity instance (who is in it, where it runs), or null once it has ended. */
  async getActivityInstance(instanceId: string, signal?: AbortSignal): Promise<ActivityInstance | null> {
    const raw = await this.request<unknown>(
      `/applications/${this.creds.DISCORD_CLIENT_ID}/activity-instances/${encodeURIComponent(instanceId)}`,
      { signal },
    );
    if (raw === null) return null;
    const parsed = activityInstanceSchema.safeParse(raw);
    if (!parsed.success) throw new UserError('BAD_GATEWAY', /*i18n*/ 'Discord sent something we could not read. Try again later.');
    return parsed.data;
  }

  /** A server the bot is in, with approximate counts; null when the bot isn't there (403 or 404). */
  async getGuild(guildId: string): Promise<DiscordGuild | null> {
    return this.guildLookup(`/guilds/${encodeURIComponent(guildId)}?with_counts=true`);
  }

  /**
   * A server's public preview: works without the bot for discoverable servers. Null when Discord
   * won't show it (403 or 404), which doesn't tell whether the id is a server at all.
   */
  async getGuildPreview(guildId: string): Promise<DiscordGuild | null> {
    return this.guildLookup(`/guilds/${encodeURIComponent(guildId)}/preview`);
  }

  private async guildLookup(path: string): Promise<DiscordGuild | null> {
    let raw: unknown;
    try {
      raw = await this.request<unknown>(path);
    } catch (err) {
      if (err instanceof DiscordApiError && err.status === 403) return null;
      throw err;
    }
    if (raw === null) return null;
    const parsed = guildSchema.safeParse(raw);
    if (!parsed.success) throw new DiscordApiError(502, 'Discord sent a guild we could not read');
    return parsed.data;
  }

  /** A channel the bot can see (its type tells an announcement channel), or null when it's gone (404). */
  async getChannel(channelId: string): Promise<DiscordChannel | null> {
    const raw = await this.request<unknown>(`/channels/${encodeURIComponent(channelId)}`);
    if (raw === null) return null;
    const parsed = channelSchema.safeParse(raw);
    if (!parsed.success) throw new DiscordApiError(502, 'Discord sent a channel we could not read');
    return parsed.data;
  }

  /** Whether a user is in a server the bot is in (`GET /guilds/{id}/members/{user}`); 404 means not. Other failures throw. */
  async isGuildMember(guildId: string, userId: string): Promise<boolean> {
    return (await this.request<unknown>(`/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`)) !== null;
  }

  /** Posts a message as the bot in a server channel; mentions in it never notify. Null when the channel is gone (404). */
  async createMessage(channelId: string, message: BotMessage): Promise<SentMessage | null> {
    const body = JSON.stringify({ ...message, allowed_mentions: { parse: [] } });
    return sentOf(await this.request<unknown>(`/channels/${encodeURIComponent(channelId)}/messages`, { method: 'POST', body }));
  }

  /**
   * Writes to one person as the bot. Null when Discord knows no such person or chat (404); throws 403 when
   * they don't take messages from Rok or share nothing with it.
   */
  async sendDirectMessage(userId: string, message: BotMessage): Promise<SentMessage | null> {
    const body = JSON.stringify({ recipient_id: userId });
    const chat = sentOf(await this.request<unknown>('/users/@me/channels', { method: 'POST', body }));
    return chat && this.createMessage(chat.id, message);
  }

  /** Publishes a message of an announcement channel to every server that follows the channel. */
  async crosspost(channelId: string, messageId: string): Promise<void> {
    const path = `/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}/crosspost`;
    await this.request<unknown>(path, { method: 'POST' });
  }

  /**
   * Sends a follow-up message on an interaction (`POST /webhooks/{app}/{token}`). It needs only the
   * interaction token, never the bot, so it works where Rok is user-installed or installed without a
   * bot, and in DMs and group DMs. Null when Discord no longer knows the interaction (404).
   */
  async followUp(token: string, message: AppMessage): Promise<SentMessage | null> {
    return sentOf(await this.request<unknown>(this.webhookPath(token), { method: 'POST', body: appMessageForm(message) }, null));
  }

  /**
   * Edits a follow-up sent with the same interaction token (only that token may edit it, and only
   * while it is valid: 15 minutes). Null when the message is gone (404).
   */
  async editFollowUp(token: string, messageId: string, message: AppMessage): Promise<SentMessage | null> {
    const path = `${this.webhookPath(token)}/messages/${encodeURIComponent(messageId)}`;
    return sentOf(await this.request<unknown>(path, { method: 'PATCH', body: appMessageForm(message) }, null));
  }

  /**
   * Uploads a picture as a short-lived app attachment with the player's own access token (any scope
   * will do) and returns its Discord CDN URL, the only kind `openShareMomentDialog` takes.
   */
  async uploadAttachment(accessToken: string, png: Buffer, filename: string): Promise<string> {
    const form = new FormData();
    form.set('file', new Blob([Uint8Array.from(png)], { type: 'image/png' }), filename);
    const uploaded = attachmentSchema.safeParse(
      await this.request<unknown>(
        `/applications/${this.creds.DISCORD_CLIENT_ID}/attachment`,
        { method: 'POST', body: form },
        { bearer: accessToken },
      ),
    );
    if (!uploaded.success) throw new DiscordApiError(502, 'Discord returned no attachment URL');
    return uploaded.data.attachment.url;
  }

  private webhookPath(token: string): string {
    return `/webhooks/${this.creds.DISCORD_CLIENT_ID}/${encodeURIComponent(token)}`;
  }
}

/**
 * A message the app sends through an interaction token: text, buttons and at most one PNG. Mentions in
 * the text show as clickable names but never notify anyone (no users, roles or @everyone).
 */
export interface AppMessage {
  content: string;
  components?: readonly object[];
  /** On edits it replaces the picture the message had; without one that picture goes. */
  image?: { png: Buffer; filename: string };
}

/** A message Discord took. */
export interface SentMessage {
  id: string;
}

const sentMessage = z.object({ id: z.string() });
const attachmentSchema = z.object({ attachment: z.object({ url: z.url() }) });

function sentOf(body: unknown): SentMessage | null {
  return sentMessage.safeParse(body).data ?? null;
}

/**
 * The multipart body Discord takes for a message with a file. On edits only the listed attachments are
 * kept: a new picture replaces the old one, and none removes it.
 */
export function appMessageForm(message: AppMessage): FormData {
  const { image } = message;
  const payload = {
    content: message.content,
    allowed_mentions: { parse: [] },
    components: message.components ?? [],
    attachments: image ? [{ id: 0, filename: image.filename }] : [],
  };
  const form = new FormData();
  form.set('payload_json', JSON.stringify(payload));
  if (image) form.set('files[0]', new Blob([Uint8Array.from(image.png)], { type: 'image/png' }), image.filename);
  return form;
}

/**
 * Uploads a picture the player is about to share (Discord's share dialog) with their own access token,
 * turning Discord trouble into messages they can act on.
 */
export async function shareMomentUrl(discord: DiscordApi, accessToken: string, png: Buffer, filename: string): Promise<string> {
  try {
    return await discord.uploadAttachment(accessToken, png, filename);
  } catch (err) {
    // 401: the token from this launch's sign-in no longer works.
    if (err instanceof DiscordApiError && err.status === 401) {
      throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Discord sign-in ran out. Reopen Rok and try again.', undefined, { cause: err });
    }
    throw new UserError('BAD_GATEWAY', /*i18n*/ "Discord didn't take the picture. Try again in a moment.", undefined, { cause: err });
  }
}

export function discordAvatarUrl(user: Pick<DiscordUser, 'id' | 'avatar'>): string {
  if (user.avatar) return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`;
  // Discord picks the default avatar from the snowflake; dev users ("dev-alice") get one by length.
  const index = /^\d+$/.test(user.id) ? Number((BigInt(user.id) >> 22n) % 6n) : user.id.length % 6;
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}
