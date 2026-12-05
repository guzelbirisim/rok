import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { SessionView } from '@rok/shared';
import { viewerTeams } from './outcome';

type FlagSession = Pick<SessionView, 'seats' | 'yourSeats' | 'flagPending'>;

/** The viewer's part in a paused game: decide (would-be winner), wait as the side out of time, or watch. */
export type FlagRole = 'decide' | 'flagged' | 'watch';

export function flagRole(session: FlagSession): FlagRole | null {
  const pending = session.flagPending;
  if (!pending) return null;
  const teams = viewerTeams(session);
  if (teams.size === 0) return 'watch';
  return pending.decidedBy.some((team) => teams.has(team)) ? 'decide' : 'flagged';
}

/** "mira and lou": the players on the seats `pick` selects, or null when they are all empty. */
function namesOf(session: FlagSession, pick: (seat: SessionView['seats'][number]) => boolean, i18n: I18n): string | null {
  const names = [...new Set(session.seats.flatMap((s) => (pick(s) && s.user ? [s.user.name] : [])))];
  return names.length > 0 ? new Intl.ListFormat(i18n.locale).format(names) : null;
}

/** The overlay's words for each part: who ran out, and who decides. */
export function flagCopy(session: FlagSession, role: FlagRole, i18n: I18n): { title: string; text: string } {
  const pending = session.flagPending;
  const flagged = namesOf(session, (s) => s.clock === pending?.flagged, i18n);
  const deciders = namesOf(session, (s) => pending?.decidedBy.includes(s.team) ?? false, i18n);
  const outOfTime = i18n._(msg`Out of time`);
  switch (role) {
    case 'decide':
      return {
        title: flagged ? i18n._(msg`Time's up for ${flagged}`) : outOfTime,
        text: i18n._(msg`Take the win, or give them 2:00 and keep playing.`),
      };
    case 'flagged':
      return {
        title: outOfTime,
        text: deciders ? i18n._(msg`${deciders} can let you keep playing.`) : i18n._(msg`The other side can let you keep playing.`),
      };
    case 'watch':
      return { title: outOfTime, text: deciders ? i18n._(msg`Waiting for ${deciders}.`) : i18n._(msg`Waiting for the other side.`) };
  }
}

/**
 * Whole seconds until a server deadline, counted down on this device: the view's transit delay
 * beyond the fastest one seen (`offset`, see clockMath) is already gone, like on a running clock.
 */
export function secondsLeft(deadlineAt: number, serverNow: number, receivedAt: number, offset: number, now: number): number {
  const atReceipt = deadlineAt - serverNow - Math.max(0, receivedAt - serverNow - offset);
  return Math.max(0, Math.ceil((atReceipt - (now - receivedAt)) / 1000));
}
