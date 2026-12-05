// Part of the lazy telemetry runtime: small pure helpers for the envelope and error reports.
import type { TelemetryPlatform } from '@rok/shared';

/** The browser family from a user agent string. Order matters: most browsers also claim Chrome and Safari. */
export function browserFamily(ua: string): TelemetryPlatform {
  if (/SamsungBrowser\//.test(ua)) return 'samsung';
  if (/OPR\/|Opera/.test(ua)) return 'opera';
  if (/Edg(?:A|iOS)?\//.test(ua)) return 'edge';
  if (/Firefox\/|FxiOS\//.test(ua)) return 'firefox';
  if (/Chrome\/|CriOS\//.test(ua)) return 'chrome';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}

/** `en` from `en-US`; anything odd becomes `und` (undetermined). */
export function languagePart(tag: string): string {
  const lang = tag.split('-')[0]?.toLowerCase() ?? '';
  return /^[a-z]{2,3}$/.test(lang) ? lang : 'und';
}

/**
 * The top stack frames as `file:line`. Only the file name is kept: no origin, path, query or column,
 * so nothing in a URL can leak.
 */
export function topFrames(stack: string | undefined, max = 5): string[] {
  if (!stack) return [];
  const frames: string[] = [];
  for (const line of stack.split('\n')) {
    // Chrome: "    at fn (https://host/assets/index-abc.js:12:345)"; Firefox and Safari: "fn@https://host/x.js:12:345".
    const match = /([\w.@-]+?\.[cm]?[jt]sx?)(?:\?[^:\s)]*)?:(\d{1,7}):\d+\)?\s*$/.exec(line);
    if (!match) continue;
    frames.push(`${match[1]}:${match[2]}`);
    if (frames.length === max) break;
  }
  return frames;
}

/** A short stable hash (FNV-1a, 8 hex digits) that groups reports of the same error without sending the stack. */
export function stackHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** A random id for this page load (32 hex digits). It lives in memory only and is never tied to an account. */
export function randomSessionId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}
