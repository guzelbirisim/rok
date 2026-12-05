import * as Sentry from '@sentry/node';
import { TRPCError } from '@trpc/server';
import { getHTTPStatusCodeFromError } from '@trpc/server/http';
import type { Env } from '../env';

/**
 * Server error reports to Hisar's GlitchTip (Sentry protocol). Off unless SENTRY_DSN is set.
 * Errors only: no tracing, profiling, logs, request data or automatic breadcrumbs.
 *
 * Discord's Developer Policy rules out sending user, guild or channel ids, names and tokens, the same
 * as telemetry: tags are low-cardinality context (route template, procedure, ws message type, mode,
 * job), and `scrubEvent` strips anything id-like that slips into an event anyway.
 */
export interface ErrorTags {
  /** `http` or `ws`. */
  transport?: 'http' | 'ws';
  /** Fastify route template, never a URL. */
  route?: string;
  /** tRPC procedure path, e.g. `sessions.move`. */
  procedure?: string;
  /** tRPC call type: query, mutation, subscription. */
  type?: string;
  /** Game mode id. */
  mode?: string;
  /** Background job or timer that failed. */
  job?: string;
  /** Event bus event whose listener failed. */
  event?: string;
}

let enabled = false;

/**
 * Starts reporting when SENTRY_DSN is set; otherwise does nothing. Returns whether it started.
 * `overrides` is for tests: a recording transport, and no process-level handlers in the test worker.
 */
export function initErrorTracking(
  env: Pick<Env, 'SENTRY_DSN' | 'ROK_VERSION'>,
  overrides?: Pick<Sentry.NodeOptions, 'transport' | 'integrations'>,
): boolean {
  if (!env.SENTRY_DSN) return false;
  // Only the integrations that report errors: the defaults add request data, console and http
  // breadcrumbs (URLs with query strings) and local variables, all of which can carry ids.
  Sentry.initWithoutDefaultIntegrations({
    dsn: env.SENTRY_DSN,
    release: env.ROK_VERSION || undefined,
    environment: 'dev',
    // `sendDefaultPii: false` in SDK 11 terms (the option became `dataCollection`): collect nothing about people or requests.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    tracesSampleRate: 0,
    includeLocalVariables: false,
    integrations: [
      Sentry.eventFiltersIntegration(),
      Sentry.functionToStringIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
      Sentry.contextLinesIntegration(),
      Sentry.nodeContextIntegration(),
      Sentry.onUncaughtExceptionIntegration(),
      // Strict keeps Node's default: an unhandled rejection still ends the process, after it is reported.
      Sentry.onUnhandledRejectionIntegration({ mode: 'strict' }),
    ],
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    ...overrides,
  });
  enabled = true;
  return true;
}

/** Sends what is queued and stops reporting (shutdown). */
export async function closeErrorTracking(): Promise<void> {
  if (!enabled) return;
  enabled = false;
  await Sentry.close(2000);
}

/**
 * Reports an unexpected failure. Expected ones are skipped: UserError and any other 4xx (TRPCError
 * codes like BAD_REQUEST or NOT_FOUND, Fastify's `statusCode`). A 5xx TRPCError reports its cause.
 */
export function captureError(err: unknown, tags: ErrorTags = {}): void {
  if (!enabled || isExpected(err)) return;
  const reported = err instanceof TRPCError && err.cause ? err.cause : err;
  Sentry.captureException(reported, { tags: definedTags(tags) });
}

/** Whether `err` is a failure the caller expects (bad input, missing thing, no access): a status below 500. */
export function isExpected(err: unknown): boolean {
  if (err instanceof TRPCError) return getHTTPStatusCodeFromError(err) < 500;
  const status = typeof err === 'object' && err !== null && 'statusCode' in err ? err.statusCode : undefined;
  return typeof status === 'number' && status < 500;
}

function definedTags(tags: ErrorTags): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tags)) if (value) out[key] = value;
  return out;
}

// Discord snowflakes (17-20 digits) and token-like runs (bot, OAuth and interaction tokens, JWTs).
const ID_LIKE = /\b\d{17,20}\b|[A-Za-z0-9_-]{24,}(?:\.[A-Za-z0-9_-]{6,}){1,2}|[A-Za-z0-9_-]{40,}/g;

function hasIdLike(value: unknown): boolean {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
    ID_LIKE.lastIndex = 0;
    return ID_LIKE.test(String(value));
  }
  if (Array.isArray(value)) return value.some(hasIdLike);
  if (typeof value === 'object' && value !== null) return Object.values(value).some(hasIdLike);
  return false;
}

function redact(text: string | undefined): string | undefined {
  return text?.replace(ID_LIKE, ':id');
}

function withoutIdLike<T extends Record<string, unknown>>(record: T | undefined): T | undefined {
  if (!record) return record;
  for (const key of Object.keys(record)) if (hasIdLike(record[key])) delete record[key];
  return record;
}

/** Breadcrumbs with URLs are dropped; the rest lose id-like values. */
export function scrubBreadcrumb(crumb: Sentry.Breadcrumb): Sentry.Breadcrumb | null {
  if (crumb.type === 'http' || crumb.category === 'http' || crumb.category === 'fetch' || crumb.category === 'navigation') return null;
  crumb.message = redact(crumb.message);
  crumb.data = withoutIdLike(crumb.data);
  return crumb;
}

/** beforeSend: no user, no request headers, cookies, query, body or env, and nothing id-like in tags, extra or breadcrumbs. */
export function scrubEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  delete event.user;
  if (event.request) {
    delete event.request.headers;
    delete event.request.cookies;
    delete event.request.query_string;
    delete event.request.data;
    delete event.request.env;
    if (event.request.url) event.request.url = redact(event.request.url.split('?')[0]!);
  }
  event.tags = withoutIdLike(event.tags);
  event.extra = withoutIdLike(event.extra);
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.flatMap((crumb) => scrubBreadcrumb(crumb) ?? []);
  event.message = redact(event.message);
  for (const exception of event.exception?.values ?? []) exception.value = redact(exception.value);
  return event;
}
