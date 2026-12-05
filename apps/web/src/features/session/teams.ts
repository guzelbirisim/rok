import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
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

/** 'white' → 'White', 'team-a' → 'Team a' (other ids stay as they are, capitalized). */
export function defaultTeamLabel(team: string): MessageDescriptor {
  if (team === 'white') return msg`White`;
  if (team === 'black') return msg`Black`;
  const words = team.replaceAll(/[-_]+/g, ' ');
  const text = words.charAt(0).toUpperCase() + words.slice(1);
  return { id: text, message: text };
}

/** The line over a waiting table's title: "kai opened a table · 3+0", or "Your table · 3+0" for the host. */
export function tableHeadline(hostName: string | null, describe: string): MessageDescriptor {
  return hostName ? msg`${hostName} opened a table · ${describe}` : msg`Your table · ${describe}`;
}

/** What a team's seats are, for the team panel: "Board 1 White, Board 2 Black". */
export function teamCaption(seats: readonly Pick<SeatView, 'label'>[]): string {
  return seats.map((s) => s.label).join(', ');
}
