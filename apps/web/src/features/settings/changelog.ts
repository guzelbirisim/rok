import type { ChangelogEntry } from '@rok/shared';

/**
 * The entry to show once after an update: the newest, when this device last saw an older one. A device that never
 * saw any (`seen` null) gets it only when it was used before (`returning`); a first visit starts fresh.
 */
export function entryToShow(changelog: readonly ChangelogEntry[], seen: string | null, returning: boolean): ChangelogEntry | null {
  const newest = changelog[0];
  if (!newest || newest.id === seen) return null;
  return seen === null && !returning ? null : newest;
}
