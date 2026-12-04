import type { SeatView } from '@rok/shared';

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

/** The line over a waiting table's title: "kai opened a table · 3+0", or "Your table · 3+0" for the host. */
export function tableHeadline(hostName: string | null, describe: string): string {
  return `${hostName ? `${hostName} opened a table` : 'Your table'} · ${describe}`;
}

/** What a team's seats are, for the team panel: "Board 1 White, Board 2 Black". */
export function teamCaption(seats: readonly Pick<SeatView, 'label'>[]): string {
  return seats.map((s) => s.label).join(', ');
}
