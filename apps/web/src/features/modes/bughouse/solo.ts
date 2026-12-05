import type { PublicUser, SeatView } from '@rok/shared';

/**
 * The solo player of a 2v1 (Bughouse, Hand and brain): the one person sitting in more than one seat,
 * both of their team's, with that team. Null when every player has one seat.
 */
export function soloPlayer(session: { seats: readonly Pick<SeatView, 'user' | 'team'>[] }): { user: PublicUser; team: string } | null {
  const seen = new Set<string>();
  for (const { user, team } of session.seats) {
    if (!user) continue;
    if (seen.has(user.id)) return { user, team };
    seen.add(user.id);
  }
  return null;
}

/**
 * At a waiting table of two teams of two with three seated: who will play alone (the one by themselves on
 * a team) and that team. Null until exactly one seat is free.
 */
export function tableSolo(seats: readonly Pick<SeatView, 'user' | 'team'>[]): { user: PublicUser; team: string } | null {
  if (seats.filter((s) => s.user).length !== seats.length - 1) return null;
  const free = seats.find((s) => !s.user);
  const mate = seats.find((s) => s.user && s.team === free?.team)?.user;
  return free && mate ? { user: mate, team: free.team } : null;
}
