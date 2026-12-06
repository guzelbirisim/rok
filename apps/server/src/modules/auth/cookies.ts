import type { FastifyReply, FastifyRequest } from 'fastify';

/** Where the previous release kept these cookies (unprefixed); still read and cleared for sign-ins started before an update. */
const LEGACY_PATH = '/api/auth';

function readCookie(req: FastifyRequest, name: string): string | null {
  for (const part of req.headers.cookie?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return null;
}

/**
 * On https the cookie carries the `__Host-` prefix (Secure, Path=/, no Domain): an app on a sibling
 * subdomain can't plant it to sign a visitor into the attacker's account. Plain http (local
 * development) can't use the prefix.
 */
export const authCookieName = (name: string, secure: boolean): string => (secure ? `__Host-${name}` : name);

/** The auth cookie `name`, else its unprefixed copy from the previous release. */
export function readAuthCookie(req: FastifyRequest, name: string, secure: boolean): string | null {
  return readCookie(req, authCookieName(name, secure)) ?? (secure ? readCookie(req, name) : null);
}

/** Sets an HttpOnly, host-only sign-in cookie. */
export function setAuthCookie(reply: FastifyReply, name: string, value: string, maxAgeSeconds: number, secure: boolean): void {
  reply.header(
    'Set-Cookie',
    `${authCookieName(name, secure)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`,
  );
}

/** Clears the auth cookie `name` and the previous release's copy of it. */
export function clearAuthCookie(reply: FastifyReply, name: string, secure: boolean): void {
  setAuthCookie(reply, name, '', 0, secure);
  reply.header('Set-Cookie', `${name}=; Path=${LEGACY_PATH}; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`);
}
