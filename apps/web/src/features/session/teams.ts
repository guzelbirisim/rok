import type { SeatView } from '@chessdc/shared';

/** Seats grouped by team, teams in the order they first appear. */
export function seatTeams(seats: readonly SeatView[]): { team: string; seats: SeatView[] }[] {
  const groups = new Map<string, SeatView[]>();
  for (const seat of seats) {
    const group = groups.get(seat.team);
    if (group) group.push(seat);
    else groups.set(seat.team, [seat]);
  }
  return [...groups].map(([team, list]) => ({ team, seats: list }));
}

/** 'white' → 'White', 'team-a' → 'Team a'. */
export function defaultTeamLabel(team: string): string {
  const words = team.replaceAll(/[-_]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
