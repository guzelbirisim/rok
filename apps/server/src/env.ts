import path from 'node:path';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  /** 127.0.0.1 by default; use 0.0.0.0 only behind a reverse proxy/container that needs it. */
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(3001),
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
   * Port of the Prometheus endpoint (/metrics, on all interfaces, never through the public app).
   * Unset or empty: no metrics endpoint.
   */
  METRICS_PORT: z.union([z.literal(''), z.coerce.number().int().min(1).max(65_535)]).optional(),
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
