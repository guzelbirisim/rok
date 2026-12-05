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

export interface ActivityInstance {
  application_id: string;
  instance_id: string;
  launch_id: string;
  location: { id: string; kind: 'gc' | 'pc'; channel_id: string; guild_id?: string | null };
  users: string[];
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

  /** Calls the Discord REST API; waits out one 429 using `retry_after`. Returns null for 404 and 204. */
  async request<T>(path: string, init: RequestInit = {}, auth: Auth = { bot: true }): Promise<T | null> {
    const headers = new Headers(init.headers);
    if (auth && 'bot' in auth) headers.set('Authorization', `Bot ${this.creds.DISCORD_BOT_TOKEN}`);
    if (auth && 'bearer' in auth) headers.set('Authorization', `Bearer ${auth.bearer}`);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${API}${path}`, { ...init, headers });
      metrics.discordCall(init.method ?? 'GET', path, res.status);
      if (res.status === 429 && attempt === 0) {
        const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
        await sleep(Math.ceil((body.retry_after ?? 1) * 1000), undefined, { signal: init.signal ?? undefined });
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
  getActivityInstance(instanceId: string, signal?: AbortSignal): Promise<ActivityInstance | null> {
    return this.request<ActivityInstance>(
      `/applications/${this.creds.DISCORD_CLIENT_ID}/activity-instances/${encodeURIComponent(instanceId)}`,
      { signal },
    );
  }

  /**
   * Sends a follow-up message on an interaction (`POST /webhooks/{app}/{token}`). It needs only the
   * interaction token, never the bot, so it works where Rok is user-installed or installed without a
   * bot, and in DMs and group DMs. Returns the message id, or null when Discord no longer knows the
   * interaction (404).
   */
  async followUp(token: string, message: AppMessage): Promise<string | null> {
    const sent = await this.request<unknown>(this.webhookPath(token), { method: 'POST', body: appMessageForm(message) }, null);
    return sentMessage.safeParse(sent).data?.id ?? null;
  }

  /**
   * Edits a follow-up sent with the same interaction token (only that token may edit it, and only
   * while it is valid: 15 minutes). False when the message is gone (404).
   */
  async editFollowUp(token: string, messageId: string, message: AppMessage): Promise<boolean> {
    const path = `${this.webhookPath(token)}/messages/${encodeURIComponent(messageId)}`;
    return (await this.request<unknown>(path, { method: 'PATCH', body: appMessageForm(message) }, null)) !== null;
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

/** A message the app sends through an interaction token: text, buttons and at most one PNG. */
export interface AppMessage {
  content: string;
  /** Discord user ids the message may ping; nobody else (no roles, no @everyone) ever is. */
  pings?: readonly string[];
  components?: readonly object[];
  image?: { png: Buffer; filename: string };
}

const sentMessage = z.object({ id: z.string() });
const attachmentSchema = z.object({ attachment: z.object({ url: z.url() }) });

/**
 * The multipart body Discord takes for a message with a file. On edits the listed attachments are the
 * ones kept, so a new picture replaces the old one.
 */
export function appMessageForm(message: AppMessage): FormData {
  const { image } = message;
  const payload = {
    content: message.content,
    allowed_mentions: { parse: [], users: message.pings ?? [] },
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
