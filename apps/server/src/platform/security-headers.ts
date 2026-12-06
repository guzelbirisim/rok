/**
 * Content Security Policy for the web app's HTML. It runs on our origin as a website and inside Discord's
 * Activity iframe (`<app id>.discordsays.com`, API calls through `/.proxy/`, still same-origin), so everything
 * it loads is 'self': Vite's hashed scripts and styles, bundled fonts, the Stockfish worker and its wasm
 * ('wasm-unsafe-eval'), proxied avatars. Board themes and piece sets use data: SVGs; share images use
 * blob: URLs; toasts and the board inject <style> tags, hence 'unsafe-inline' for styles only.
 * Sent as Report-Only until it has been checked in Discord's clients (desktop, web, mobile): browsers log
 * violations to the console without blocking anything.
 */
export const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "media-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self' https://discord.com https://*.discord.com https://*.discordsays.com",
].join('; ');
export const WEB_CSP_HEADER = 'Content-Security-Policy-Report-Only';

/**
 * Headers on every response. The app uses no camera, microphone, location, payments or USB, so those are off
 * (clipboard, share and fullscreen stay allowed). HSTS only when the public address is https (not in dev); it
 * leaves out includeSubDomains, so other sites on the parent domain are untouched.
 */
export function securityHeaders(publicUrl: string): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  };
  if (publicUrl.startsWith('https://')) headers['Strict-Transport-Security'] = 'max-age=31536000';
  return headers;
}

/** Raster types the avatar proxies pass on. SVG (or HTML, by sniffing) could run script on our origin. */
const PROXIED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** The upstream `Content-Type` if it's an allowed raster image, else null. */
export function proxiedImageType(contentType: string | null | undefined): string | null {
  const type = contentType?.split(';')[0]?.trim().toLowerCase();
  return type && PROXIED_IMAGE_TYPES.includes(type) ? type : null;
}

/** Headers on proxied images, so a browser never treats one as a page or as a script. */
export const PROXIED_IMAGE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
} as const;
