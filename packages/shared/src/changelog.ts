// Zod-free: the website's What's new chunk imports it.

export interface ChangelogEntry {
  /**
   * The release's day (`YYYY-MM-DD`), with `.2` for a second release that day. It is what a device remembers as
   * seen and what the server remembers as announced on Discord, so never change an id once it has shipped.
   */
  id: string;
  /** Short git sha of the release, for comparing with the version in Settings > About; unknown until it merges. */
  sha?: string;
  /**
   * Two to four short lines about what players notice, in English. The website translates them (`i18n._(note)`,
   * catalog area `solo`); the community server's #announcements gets them in English.
   */
  notes: readonly [string, string, ...string[]];
}

/** What's new, newest first. Add an entry for every release players should hear about. */
export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    id: '2027-01-02',
    notes: [
      /*i18n*/ 'Find an opponent: one tap for a rated game against someone your level, from any server or the website.',
      /*i18n*/ 'See which friends are online in other servers and challenge them from the new Friends page.',
      /*i18n*/ 'The Open Arena runs every day for everyone: an hour of rated games, and you can join any time.',
      /*i18n*/ 'Ratings have tiers from Wood to Master, and your profile shows the history game by game.',
    ],
  },
  {
    id: '2027-01-01',
    notes: [
      /*i18n*/ "Queue up to 5 premoves while your opponent thinks. One plays each time it's your turn.",
      /*i18n*/ 'Right-click a square to highlight it, or drag with the right button to draw an arrow. It now works on every board.',
      /*i18n*/ 'Pieces react as soon as you press them. In 4 Player Chess you can drag them too.',
    ],
  },
  {
    id: '2026-12-17',
    notes: [
      /*i18n*/ 'Flip the board during a game with the flip button or F. Only your view changes.',
      /*i18n*/ 'Endgame lessons now show your color, whose turn it is and what to aim for.',
      /*i18n*/ 'Right-click a square to mark it. Choose the highlight style in Settings.',
    ],
  },
  {
    id: '2026-12-08',
    notes: [
      /*i18n*/ 'Type /rok in any Discord chat to play. /quest opens the Daily quest, /status shows how you did and /share posts your result.',
      /*i18n*/ "It's clearer when it's your move: your bar lights up, and a knock plays if you looked away.",
      /*i18n*/ 'Rok has sound now: moves, your turn, game start and more. Set the volume or turn kinds off in Settings.',
      /*i18n*/ 'Emojis and stickers are in one list, with the ones you used last on top.',
    ],
  },
  {
    id: '2026-12-07',
    notes: [
      /*i18n*/ 'Rok now speaks Spanish, Portuguese, German, French and Russian too.',
      /*i18n*/ 'Meet the Rok crew: animated stickers, free for everyone. The tomato got juicier too.',
      /*i18n*/ 'After a few games against the computer, your You page shows your estimated rating.',
      /*i18n*/ 'Computer levels play more like real people, from first steps up to a new full-strength level 9.',
    ],
  },
  {
    id: '2026-12-06.2',
    notes: [
      /*i18n*/ 'Updates no longer cost you a game. Clocks pause while Rok restarts, and you land right back in your game.',
      /*i18n*/ 'A small note tells you when an update is coming, so you can finish your game first.',
      /*i18n*/ "Settings shows which version you're on and what's new.",
    ],
  },
  {
    id: '2026-12-06',
    sha: '03abc93',
    notes: [
      /*i18n*/ 'Send emoji reactions while you play or watch.',
      /*i18n*/ 'New piece sets and boards to unlock with achievements.',
      /*i18n*/ 'Clocks sit next to the board. Move them in Settings.',
      /*i18n*/ 'Rok reconnects faster after a hiccup, with a Try now button.',
    ],
  },
  {
    id: '2026-12-05',
    sha: 'ab50719',
    notes: [
      /*i18n*/ 'Rok speaks Turkish. Pick it in Settings, or let it follow Discord.',
      /*i18n*/ "Challenges expire after 2 minutes, so old ones don't pile up.",
      /*i18n*/ 'Every Learn lesson is open, with a Start here guide.',
      /*i18n*/ 'Lots of small fixes across Play, Chaos and Learn.',
    ],
  },
];

/** Release day of an entry, for showing it as a date. */
export function releasedOn(entry: ChangelogEntry): Date {
  return new Date(`${entry.id.slice(0, 10)}T12:00:00Z`);
}
