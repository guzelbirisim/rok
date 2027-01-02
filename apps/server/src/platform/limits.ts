import type { IncomingMessage } from 'node:http';
import { isIPv4, isIPv6 } from 'node:net';
import { UserError } from '../i18n';
import type { TimeSource } from '../sessions/time';
import { metrics } from './metrics';

/** A token bucket: `burst` calls at once, refilled at `perMinute` (fractions allowed: 0.2 is one every 5 minutes). */
export interface Quota {
  burst: number;
  perMinute: number;
}

/**
 * Per-caller quotas, keyed by user id when signed in, else by client address (`callerKey`). Discord's Activity
 * proxy hides players' addresses behind a few shared ones, so address-keyed quotas are generous or charged
 * only for failures; signed-in calls are the ones held tight.
 */
export const QUOTAS = {
  /** Discord sign-ins that failed (bad or replayed codes); successful ones cost nothing. */
  signInFailures: { burst: 20, perMinute: 10 },
  /** Rooms a user hasn't been in lately (`takeNew`): each may cost Discord lookups on the bot token. */
  newRoom: { burst: 10, perMinute: 6 },
  tournamentCreate: { burst: 5, perMinute: 0.2 },
  /** Computer games and PGNs stored from the browser; each parses up to 200 KB synchronously. */
  gameSave: { burst: 20, perMinute: 10 },
  /** chess.com lookups and imports: they share one queue to chess.com with everyone. */
  chesscom: { burst: 30, perMinute: 20 },
  /** chess.com avatars, by address (an <img> sends no token). */
  chesscomAvatar: { burst: 60, perMinute: 30 },
  /** Telemetry batches from one address; a proxy can carry many players. */
  telemetryAddress: { burst: 300, perMinute: 300 },
  /** Telemetry batches from one launch (session id) at one address. */
  telemetrySession: { burst: 20, perMinute: 20 },
  /** Tablebase API calls for positions not cached yet; a rook ending drill needs a few a minute. */
  tablebase: { burst: 30, perMinute: 10 },
  /** Rok server membership checks: answers are cached, but each miss is a Discord call on the bot token. */
  communityMembership: { burst: 20, perMinute: 6 },
  /** Reports about players: a maintainer reads each one. */
  report: { burst: 10, perMinute: 0.5 },
  /** Friends lookups: each can ask about a whole friends list. */
  friendLookup: { burst: 10, perMinute: 4 },
  /** Challenges to people outside the room. */
  invite: { burst: 15, perMinute: 6 },
  /** Discord reminders switched on or off; switching one on sends a message. */
  reminder: { burst: 8, perMinute: 4 },
  /** Searches for an opponent started or changed. */
  search: { burst: 20, perMinute: 15 },
  /** Joining, leaving and pausing a tournament: in the Open Arena each one reaches every open page. */
  tournamentSeat: { burst: 10, perMinute: 6 },
} as const satisfies Record<string, Quota>;

export type QuotaName = keyof typeof QUOTAS;

/** How many different things one caller may ask about in a day (UTC), counted by `takeDistinct`; repeats are free. */
export const DAILY_CAPS = {
  /**
   * Hash prefixes in friends lookups: a full friends list (MAX_FRIENDS) and some changes to it. Going through all
   * 65,536 to list everyone on Rok would take two months.
   */
  friendPrefixes: 1_100,
  /** People whose status someone follows as Discord friends. */
  friendIds: 1_100,
  /** Players one person reports, so nobody can fill the maintainers' list alone. */
  reported: 10,
} as const;

export type DailyCapName = keyof typeof DAILY_CAPS;

const DAY_MS = 24 * 60 * 60_000;
/** Rooms a user was in within this long don't count as new again. */
const SEEN_MS = 10 * 60_000;
/** Buckets and seen entries kept before the least recently used are forgotten (a forgotten bucket is full). */
const MAX_ENTRIES = 100_000;

/** WebSocket ceilings (M-2). Subscriptions: a page holds about a dozen feeds; batches are capped the same. */
export const MAX_SUBSCRIPTIONS_PER_SOCKET = 40;
/** Signed-in sockets per user: tabs, the Activity and a phone, with room to spare. */
export const MAX_SOCKETS_PER_USER = 20;
/**
 * Open sockets per client address. High because Discord's proxy brings many players in on few addresses: this
 * only stops one machine from opening sockets without end.
 */
export const MAX_SOCKETS_PER_ADDRESS = 1_000;
/** Largest WebSocket message: subscription requests are small (ws would buffer 100 MiB by default). */
export const MAX_WS_PAYLOAD = 64 * 1024;
/** Largest tRPC HTTP body: games.save carries up to 200 KB of PGN. */
export const TRPC_BODY_LIMIT = 256 * 1024;
/** Calls in one HTTP batch (the web client's httpBatchLink splits at the same size). */
export const MAX_HTTP_BATCH = 10;

/**
 * In-memory token buckets and socket counts for one server. Everything is forgotten on restart, which is fine:
 * the limits are there to stop floods, not to meter anyone.
 */
export class Limits {
  private readonly time: TimeSource;
  private readonly maxEntries: number;
  /** `name key` → bucket; Map order is least recently used first. */
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  /** `name key item` → when it was last let through by `takeNew`. */
  private readonly seen = new Map<string, number>();
  /** `name key` → what `takeDistinct` let through on `today`. */
  private readonly distinct = new Map<string, Set<string>>();
  private today = 0;
  private readonly sockets = new Map<string, number>();

  constructor(time: TimeSource, maxEntries = MAX_ENTRIES) {
    this.time = time;
    this.maxEntries = maxEntries;
  }

  /** Spends one call of `key`'s `name` quota; false (and nothing spent) when it's used up. */
  take(name: QuotaName, key: string): boolean {
    const bucket = this.bucket(name, key);
    if (bucket.tokens < 1) {
      metrics.rateLimited(name);
      return false;
    }
    bucket.tokens -= 1;
    return true;
  }

  /** Whether `key` has a call of `name` left, without spending it (for quotas charged after the fact). */
  available(name: QuotaName, key: string): boolean {
    if (this.bucket(name, key).tokens >= 1) return true;
    metrics.rateLimited(name);
    return false;
  }

  /** Spends a call only for an `item` that `key` didn't get through with in the last 10 minutes. */
  takeNew(name: QuotaName, key: string, item: string): boolean {
    const id = `${name} ${key} ${item}`;
    const now = this.time.now();
    const last = this.seen.get(id);
    this.seen.delete(id);
    if ((last === undefined || now - last >= SEEN_MS) && !this.take(name, key)) return false;
    this.seen.set(id, now);
    trim(this.seen, this.maxEntries);
    return true;
  }

  /** Counts the `items` that are new to `key` today; false (and nothing counted) when they don't all fit its daily cap. */
  takeDistinct(name: DailyCapName, key: string, items: readonly string[]): boolean {
    const today = Math.floor(this.time.now() / DAY_MS);
    if (today !== this.today) {
      this.today = today;
      this.distinct.clear();
    }
    const id = `${name} ${key}`;
    const counted = this.distinct.get(id) ?? new Set<string>();
    const fresh = new Set(items.filter((item) => !counted.has(item)));
    if (counted.size + fresh.size > DAILY_CAPS[name]) {
      metrics.rateLimited(name);
      return false;
    }
    for (const item of fresh) counted.add(item);
    this.distinct.delete(id);
    this.distinct.set(id, counted);
    trim(this.distinct, this.maxEntries);
    return true;
  }

  /** Counts one open socket under `key`; null when `max` are open already. Call the release once it closes. */
  openSocket(key: string, max: number): (() => void) | null {
    const open = this.sockets.get(key) ?? 0;
    if (open >= max) {
      metrics.rateLimited(key.startsWith('user:') ? 'socketsPerUser' : 'socketsPerAddress');
      return null;
    }
    this.sockets.set(key, open + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const left = (this.sockets.get(key) ?? 1) - 1;
      if (left > 0) this.sockets.set(key, left);
      else this.sockets.delete(key);
    };
  }

  private bucket(name: QuotaName, key: string): { tokens: number; at: number } {
    const { burst, perMinute } = QUOTAS[name];
    const id = `${name} ${key}`;
    const now = this.time.now();
    const old = this.buckets.get(id);
    const bucket = old
      ? { tokens: Math.min(burst, old.tokens + (Math.max(0, now - old.at) * perMinute) / 60_000), at: Math.max(now, old.at) }
      : { tokens: burst, at: now };
    // Re-inserted, so the map stays in least recently used order.
    this.buckets.delete(id);
    this.buckets.set(id, bucket);
    trim(this.buckets, this.maxEntries);
    return bucket;
  }
}

function trim(map: Map<string, unknown>, max: number): void {
  for (const key of map.keys()) {
    if (map.size <= max) return;
    map.delete(key);
  }
}

/** The key a caller's quotas are counted under: the user when signed in, else the client address. */
export function callerKey(userId: string | null | undefined, ip: string | undefined): string {
  return userId ? `user:${userId}` : `ip:${ip ?? 'unknown'}`;
}

/** The 429 a player reads when they hit a limit. */
export function tooManyRequests(): UserError {
  return new UserError('TOO_MANY_REQUESTS', /*i18n*/ 'Slow down a little, then try again in a minute.');
}

/** The 429 for a daily cap. */
export function tooManyToday(): UserError {
  return new UserError('TOO_MANY_REQUESTS', /*i18n*/ "That's a lot of people for one day. Try again tomorrow.");
}

/**
 * The client's address, as the `hops` trusted proxies in front of the server (the ingress) saw it. Each proxy
 * appends the address it got the request from to X-Forwarded-For, so the client is `hops` places from the
 * end of [forwarded..., socket address]; anything further left was sent by the client and can't be trusted.
 * IPv6 addresses count per /64, since one machine usually holds a whole /64.
 */
export function clientIp(req: Pick<IncomingMessage, 'headers' | 'socket'>, hops: number): string {
  const remote = req.socket.remoteAddress ?? 'unknown';
  if (hops <= 0) return addressKey(remote);
  const header = req.headers['x-forwarded-for'];
  const forwarded = (Array.isArray(header) ? header.join(',') : (header ?? ''))
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const chain = [...forwarded, remote];
  return addressKey(chain[Math.max(0, chain.length - 1 - hops)] ?? remote);
}

function addressKey(address: string): string {
  const ip = address.startsWith('::ffff:') && isIPv4(address.slice(7)) ? address.slice(7) : address;
  if (!isIPv6(ip)) return ip;
  const [head = '', tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  const groups = [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => Number.parseInt(g, 16).toString(16))
    .join(':')}::/64`;
}
