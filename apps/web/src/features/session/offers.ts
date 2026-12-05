import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { SessionView } from '@rok/shared';
import type { OfferKind } from '../modes/types';

/** An offer as the screen shows it over the board. Without answers it's a notice that fades by itself. */
export interface ShownOffer {
  key: string;
  kind: OfferKind;
  text: string;
  accept?: () => void;
  decline?: () => void;
}

/** The other players' names ("Mira", "Mira and Lou"), or "Your opponent" when nobody else is seated. */
export function othersName(session: Pick<SessionView, 'seats' | 'yourSeats'>, i18n: I18n): string {
  const names = new Set(session.seats.filter((s) => s.user && !session.yourSeats.includes(s.id)).map((s) => s.user!.name));
  return names.size > 0 ? new Intl.ListFormat(i18n.locale).format([...names]) : i18n._(msg`Your opponent`);
}

/** A gift of time someone else made in this game ("+30 s from Mira"); the giver hears nothing. */
export function giftNotice(session: SessionView, meId: string, i18n: I18n): { key: string; text: string } | null {
  const gift = session.timeGift;
  if (!gift || gift.from.id === meId) return null;
  const name = gift.from.name;
  // Ids restart with the server, times don't; two gifts can share a millisecond.
  return { key: `gift-${gift.at}-${gift.id}`, text: i18n._(msg`+30 s from ${name}`) };
}

/** Someone who played asked for a rematch and the viewer hasn't answered yet. */
export function rematchAsk(session: SessionView, meId: string, canRematch: boolean, i18n: I18n): { key: string; text: string } | null {
  const { requestedBy, left } = session.rematch;
  if (!canRematch || !session.result || session.yourSeats.length === 0 || session.tournamentId || left.length > 0) return null;
  if (requestedBy.includes(meId)) return null;
  const askers = session.seats.filter((s) => s.user && requestedBy.includes(s.user.id)).map((s) => s.user!.name);
  if (askers.length === 0) return null;
  const names = new Intl.ListFormat(i18n.locale).format([...new Set(askers)]);
  return { key: `rematch-${session.id}`, text: i18n._(msg`${names} asked for a rematch`) };
}

/**
 * Which offers to show now. Answerable ones show while they stand (unless the viewer waved one off);
 * notices only while `fresh` (they arrived after the screen opened and haven't faded yet). Newest last.
 */
export function visibleOffers(offers: ShownOffer[], fresh: ReadonlySet<string>, dismissed: ReadonlySet<string>): ShownOffer[] {
  return offers.filter((o) => !dismissed.has(o.key) && (o.accept || o.decline ? true : fresh.has(o.key)));
}
