import path from 'node:path';
import { z } from 'zod';

const schema = z.object({
  /** Unset means production, so development-only features (dev login, schema sync, /shutdown) fail closed. */
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
  /** 127.0.0.1 by default; use 0.0.0.0 only behind a reverse proxy/container that needs it. */
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(3001),
  /**
   * How many proxies in front of the server append to X-Forwarded-For (the ingress, a tunnel). The client's
   * address, which rate limits count by, is read that many hops from the end; more would trust what clients
   * send. 0: the socket's address (nothing in front).
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
  /** Origin the website is reachable at; used for share links and the web OAuth redirect. */
  PUBLIC_URL: z.url().default('http://localhost:5173'),
  DATA_DIR: z.string().default('data'),
  SESSION_SECRET: z.string().min(32),
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_CLIENT_SECRET: z.string().min(1),
  DISCORD_BOT_TOKEN: z.string().min(1),
  /**
   * The app's public key (hex, Developer Portal > General Information). Set, the server answers
   * Discord interactions at /api/discord/interactions and bot messages get a Play now! button.
   */
  DISCORD_PUBLIC_KEY: z.union([z.literal(''), z.string().regex(/^[0-9a-fA-F]{64}$/, '64 hex characters')]).optional(),
  /** Contact put in the User-Agent for chess.com's public API (they ask for one). */
  CHESSCOM_CONTACT: z.string().default(''),
  /**
   * Tablebase for the rook endings, e.g. https://tablebase.lichess.org (needs an egress allowance).
   * Empty, the default: the engine defends and the panel says "Strong defense".
   */
  TABLEBASE_URL: z.union([z.literal(''), z.url()]).optional(),
  /**
   * Port of the Prometheus endpoint (/metrics, /drain; never through the public app).
   * Unset or empty: no metrics endpoint.
   */
  METRICS_PORT: z.union([z.literal(''), z.coerce.number().int().min(1).max(65_535)]).optional(),
  /** Interface the metrics port listens on: all of them by default, so Prometheus can scrape the pod. */
  METRICS_HOST: z.string().default('0.0.0.0'),
  /** Set: POST /drain and /shutdown on the metrics port need `Authorization: Bearer <token>`. */
  DRAIN_TOKEN: z.string().optional(),
  /**
   * Discord user ids, separated by commas, of the people who run this Rok: they get the maintainer page (reports,
   * suspensions, closing Find an opponent). Empty: nobody.
   */
  MAINTAINER_IDS: z
    .string()
    .default('')
    .transform((s) => s.split(',').flatMap((id) => id.trim() || [])),
  /** `1` turns on /api/dev/login, only with NODE_ENV=development and a localhost PUBLIC_URL. */
  DEV_LOGIN: z.string().optional(),
  /**
   * Where raw anonymous client events go: `none` (only metrics), `stdout` (one JSON line per event,
   * `"stream":"telemetry"`, for the log shipper and its 90-day store), or `sqlite:<path>` for a separate
   * SQLite file kept 90 days (relative to apps/server), e.g. `sqlite:/data/telemetry.db`.
   */
  TELEMETRY_STORE: z
    .union([z.literal('none'), z.literal('stdout'), z.string().regex(/^sqlite:.+/, 'none, stdout or sqlite:<path>')])
    .default('none'),
  /** GlitchTip (Sentry protocol) DSN for server error reports. Unset or empty: nothing is reported. */
  SENTRY_DSN: z.union([z.literal(''), z.url()]).optional(),
  /** Version of this build (the image sets it), sent as the release of error reports. */
  ROK_VERSION: z.string().optional(),
  /**
   * `1`: on start, post each release's What's new notes not posted yet to the community server's #announcements
   * (with the bot). `dry-run`: only log what would be posted. Unset, the default: nothing (development, tests).
   */
  ANNOUNCE_RELEASES: z.enum(['', '0', '1', 'dry-run']).optional(),
});

export type Env = z.infer<typeof schema>;

export const SERVER_ROOT = path.resolve(import.meta.dirname, '..');
export const REPO_ROOT = path.resolve(SERVER_ROOT, '../..');
/** Built website served in production; absent in development (Vite serves it). */
export const WEB_DIST = path.join(REPO_ROOT, 'apps/web/dist');

/** Loads `<repo>/.env` if present (real environment variables win), then validates. */
export function loadEnv(): Env {
  try {
    process.loadEnvFile(path.join(REPO_ROOT, '.env'));
  } catch (err) {
    if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) throw err;
  }
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
