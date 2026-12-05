import { setTimeout as sleep } from 'node:timers/promises';
import type { Env } from '../env';
import { metrics } from './metrics';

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
        throw new DiscordApiError(res.status, `Discord ${init.method ?? 'GET'} ${path} failed: ${res.status} ${text.slice(0, 300)}`);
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
}

export function discordAvatarUrl(user: Pick<DiscordUser, 'id' | 'avatar'>): string {
  if (user.avatar) return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`;
  // Discord picks the default avatar from the snowflake; dev users ("dev-alice") get one by length.
  const index = /^\d+$/.test(user.id) ? Number((BigInt(user.id) >> 22n) % 6n) : user.id.length % 6;
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}
