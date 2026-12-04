// Zod-free and import-free: the error screen is part of the shell's first load.

const ISSUES_URL = 'https://github.com/guzelbirisim/rok/issues/new';

/**
 * A short code for an error, shown under "Something broke" so a report says where it happened:
 * "daily-today-503" for a failed API call (its path and HTTP status), "app-typeerror" for a crash.
 */
export function errorCode(error: unknown): string {
  const data =
    typeof error === 'object' && error !== null && 'data' in error ? (error.data as { path?: unknown; httpStatus?: unknown } | null) : null;
  if (data && typeof data.httpStatus === 'number') {
    const path = typeof data.path === 'string' ? data.path.replaceAll('.', '-').toLowerCase() : 'api';
    return `${path}-${data.httpStatus}`;
  }
  if (error instanceof Error && error.name !== 'Error') return `app-${error.name.toLowerCase()}`;
  return 'app-crash';
}

/** A new GitHub issue with the code and page filled in; the player adds what they were doing. */
export function reportUrl(code: string, page: string): string {
  const body = `Error code: ${code}\nPage: ${page}\n\nWhat I was doing:\n`;
  return `${ISSUES_URL}?${new URLSearchParams({ title: `Something broke (${code})`, body })}`;
}
