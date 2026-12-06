import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PROXIED_IMAGE_HEADERS, proxiedImageType } from '../../platform/security-headers';
import type { Services } from '../../services';

const params = z.object({ id: z.string().min(1).max(64) });
const FETCH_TIMEOUT_MS = 8_000;
/** Avatars kept in memory, by size; the least recently served go first. */
const CACHE_BYTES = 8 * 1024 * 1024;

interface Avatar {
  type: string;
  body: Buffer;
}

/**
 * Discord avatars by source URL. The URL changes with the picture, so an entry never goes stale; misses for the
 * same picture share one fetch, so a page full of the same faces costs Discord one request each.
 */
export class AvatarCache {
  private readonly maxBytes: number;
  private readonly fetchAvatar: (url: URL) => Promise<Avatar | null>;
  private readonly stored = new Map<string, Avatar>();
  private readonly pending = new Map<string, Promise<Avatar | null>>();
  private bytes = 0;

  constructor(fetchAvatar: (url: URL) => Promise<Avatar | null> = fetchDiscordAvatar, maxBytes = CACHE_BYTES) {
    this.fetchAvatar = fetchAvatar;
    this.maxBytes = maxBytes;
  }

  get(url: URL): Promise<Avatar | null> {
    const key = url.toString();
    const hit = this.stored.get(key);
    if (hit) {
      // Re-inserted, so the map stays in least recently served order.
      this.stored.delete(key);
      this.stored.set(key, hit);
      return Promise.resolve(hit);
    }
    let answer = this.pending.get(key);
    if (!answer) {
      answer = this.fetchAvatar(url).then((avatar) => {
        if (avatar) this.keep(key, avatar);
        return avatar;
      });
      void answer.finally(() => this.pending.delete(key)).catch(() => undefined);
      this.pending.set(key, answer);
    }
    return answer;
  }

  private keep(key: string, avatar: Avatar): void {
    if (avatar.body.length > this.maxBytes) return;
    this.stored.set(key, avatar);
    this.bytes += avatar.body.length;
    for (const [old, entry] of this.stored) {
      if (this.bytes <= this.maxBytes) break;
      this.stored.delete(old);
      this.bytes -= entry.body.length;
    }
  }
}

async function fetchDiscordAvatar(url: URL): Promise<Avatar | null> {
  // No redirects: the host check must hold for the bytes we serve.
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).catch(() => null);
  const type = proxiedImageType(res?.headers.get('content-type'));
  if (!res?.ok || !type) return null;
  const body = await res.arrayBuffer().catch(() => null);
  return body ? { type, body: Buffer.from(body) } : null;
}

/** Same-origin proxy for Discord avatars: Discord's Activity CSP blocks images from other hosts. */
export function registerUserRoutes(app: FastifyInstance, { users }: Services, avatars = new AvatarCache()): void {
  app.get('/api/users/:id/avatar', async (req, reply) => {
    const parsed = params.safeParse(req.params);
    const source = parsed.success ? users.avatarSource(parsed.data.id) : null;
    const url = source ? URL.parse(source) : null;
    if (url?.protocol !== 'https:' || url.hostname !== 'cdn.discordapp.com') {
      return reply.status(404).send({ error: 'not_found', message: 'No avatar' });
    }
    const avatar = await avatars.get(url);
    if (!avatar) return reply.status(404).send({ error: 'not_found', message: 'No avatar' });
    // The path carries the avatar version (?v=), so each URL always shows the same picture.
    return reply
      .type(avatar.type)
      .headers(PROXIED_IMAGE_HEADERS)
      .header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
      .send(avatar.body);
  });
}
