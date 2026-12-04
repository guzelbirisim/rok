import type { ChaosDuelView, ChaosFfaView, SeatView, SessionStatus } from '@rok/shared';

/** Seats to glow: during the draft everyone still choosing, then whoever is on turn. */
export function chaosActiveSeats(session: { status: SessionStatus }, game: ChaosDuelView | ChaosFfaView): string[] {
  if (session.status !== 'active') return [];
  if (game.phase === 'draft') return game.draft?.armies.filter((a) => !a.ready).map((a) => a.army) ?? [];
  return game.board?.turn ? [game.board.turn] : [];
}

/** The status chip during the draft: what you still have to do, or who you're waiting for. */
export function chaosDraftStatus(session: { seats: SeatView[] }, game: ChaosDuelView | ChaosFfaView): string | null {
  if (game.phase !== 'draft' || !game.draft || !game.you) return null;
  const mine = game.draft.armies.find((a) => a.army === game.you);
  if (!mine?.ready) return 'Draft: pick your army';
  const waiting = game.draft.armies.filter((a) => !a.ready).map((a) => session.seats.find((s) => s.id === a.army)?.user?.name ?? a.army);
  return waiting.length > 0 ? `Ready, waiting for ${waiting.join(' and ')}` : 'Ready';
}

/** Seat card line during the draft. */
export const draftSeatLine = (game: ChaosDuelView | ChaosFfaView, army: string): string | undefined =>
  game.draft?.armies.find((a) => a.army === army)?.ready ? 'Ready' : 'Choosing an army';
