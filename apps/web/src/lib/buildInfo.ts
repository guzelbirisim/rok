/** This page's build: `ROK_VERSION` or the git sha it was built from ('dev' under Vitest). */
export const BUILD_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
/** When this page's build was made, or null under Vitest. */
export const BUILD_DATE = typeof __BUILD_DATE__ === 'string' ? new Date(__BUILD_DATE__) : null;

const SHA = /^[0-9a-f]{7,40}$/i;

/** A git sha as its short form (`1a2b3c4`); other versions as they are. */
export function shortVersion(version: string): string {
  return SHA.test(version) ? version.slice(0, 7) : version;
}

/**
 * True when the server runs a different build than this page, so the page must reload before it talks to it.
 * 'dev' (or empty) on either side means the version isn't known, which never counts as different. A short and a
 * full sha of the same commit are the same build.
 */
export function isOtherBuild(serverVersion: string, pageVersion: string = BUILD_VERSION): boolean {
  if (!serverVersion || !pageVersion || serverVersion === 'dev' || pageVersion === 'dev') return false;
  if (SHA.test(serverVersion) && SHA.test(pageVersion)) {
    const [a, b] = [serverVersion.toLowerCase(), pageVersion.toLowerCase()];
    return !(a.startsWith(b) || b.startsWith(a));
  }
  return serverVersion !== pageVersion;
}
