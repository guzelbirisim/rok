import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';

export interface ChangelogEntry {
  /**
   * The release's day (`YYYY-MM-DD`), with `.2` for a second release that day. It is what a device remembers as
   * seen, so never change an id once it has shipped.
   */
  id: string;
  /** Short git sha of the release, for comparing with the version in Settings > About; unknown until it merges. */
  sha?: string;
  /** Two to four short lines about what players notice, newest release first. */
  notes: readonly [MessageDescriptor, MessageDescriptor, ...MessageDescriptor[]];
}

/** What's new, newest first. Add an entry for every release players should hear about. */
export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    id: '2026-12-06.2',
    notes: [
      msg`Updates no longer cost you a game. Clocks pause while Rok restarts, and you land right back in your game.`,
      msg`A small note tells you when an update is coming, so you can finish your game first.`,
      msg`Settings shows which version you're on and what's new.`,
    ],
  },
  {
    id: '2026-12-06',
    sha: '03abc93',
    notes: [
      msg`Send emoji reactions while you play or watch.`,
      msg`New piece sets and boards to unlock with achievements.`,
      msg`Clocks sit next to the board. Move them in Settings.`,
      msg`Rok reconnects faster after a hiccup, with a Try now button.`,
    ],
  },
  {
    id: '2026-12-05',
    sha: 'ab50719',
    notes: [
      msg`Rok speaks Turkish. Pick it in Settings, or let it follow Discord.`,
      msg`Challenges expire after 2 minutes, so old ones don't pile up.`,
      msg`Every Learn lesson is open, with a Start here guide.`,
      msg`Lots of small fixes across Play, Chaos and Learn.`,
    ],
  },
];

/** Release day of an entry, for showing it as a date. */
export function releasedOn(entry: ChangelogEntry): Date {
  return new Date(`${entry.id.slice(0, 10)}T12:00:00Z`);
}

/**
 * The entry to show once after an update: the newest, when this device last saw an older one. A device that never
 * saw any (`seen` null) gets it only when it was used before (`returning`); a first visit starts fresh.
 */
export function entryToShow(changelog: readonly ChangelogEntry[], seen: string | null, returning: boolean): ChangelogEntry | null {
  const newest = changelog[0];
  if (!newest || newest.id === seen) return null;
  return seen === null && !returning ? null : newest;
}
