import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { ChaosDuelView, ChaosFfaView, SeatView, SessionStatus } from '@rok/shared';

/** Seats to glow: during the draft everyone still choosing, then whoever is on turn. */
export function chaosActiveSeats(session: { status: SessionStatus }, game: ChaosDuelView | ChaosFfaView): string[] {
  if (session.status !== 'active') return [];
  if (game.phase === 'draft') return game.draft?.armies.filter((a) => !a.ready).map((a) => a.army) ?? [];
  return game.board?.turn ? [game.board.turn] : [];
}

/** The viewer's turn on the board; choosing an army in the draft isn't a turn. */
export function chaosYourTurn(session: { status: SessionStatus }, game: ChaosDuelView | ChaosFfaView): { kind: 'move' } | null {
  return session.status === 'active' && game.phase === 'play' && game.you !== null && game.board?.turn === game.you
    ? { kind: 'move' }
    : null;
}

/** The status chip during the draft: what you still have to do, or who you're waiting for. */
export function chaosDraftStatus(session: { seats: SeatView[] }, game: ChaosDuelView | ChaosFfaView): MessageDescriptor | null {
  if (game.phase !== 'draft' || !game.draft || !game.you) return null;
  const mine = game.draft.armies.find((a) => a.army === game.you);
  if (!mine?.ready) return msg`Draft: pick your army`;
  const waiting = game.draft.armies.filter((a) => !a.ready).map((a) => session.seats.find((s) => s.id === a.army)?.user?.name ?? a.army);
  if (waiting.length === 0) return msg`Ready`;
  const names = new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(waiting);
  return msg`Ready, waiting for ${names}`;
}

/** Seat card line during the draft. */
export const draftSeatLine = (game: ChaosDuelView | ChaosFfaView, army: string): MessageDescriptor =>
  game.draft?.armies.find((a) => a.army === army)?.ready ? msg`Ready` : msg`Choosing an army`;
