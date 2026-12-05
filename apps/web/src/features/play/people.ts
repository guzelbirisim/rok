import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import type { ModeId, SessionSummary } from '@rok/shared';

export type MemberStatus = { kind: 'free' } | { kind: 'playing'; mode: ModeId } | { kind: 'table'; mode: ModeId };

/** What someone in the room is up to, from the lobby's games and tables: playing beats sitting at a table. */
export function memberStatus(userId: string, live: readonly SessionSummary[], tables: readonly SessionSummary[]): MemberStatus {
  const seatedIn = (sessions: readonly SessionSummary[]) => sessions.find((s) => s.seats.some((seat) => seat.user?.id === userId));
  const game = seatedIn(live);
  if (game) return { kind: 'playing', mode: game.mode };
  const table = seatedIn(tables);
  if (table) return { kind: 'table', mode: table.mode };
  return { kind: 'free' };
}

/** Free seats at a table, for "kai · 1 seat left". */
export function seatsLeftText(table: Pick<SessionSummary, 'seats'>): MessageDescriptor {
  const free = table.seats.filter((s) => !s.user).length;
  if (free === 0) return msg`full`;
  return msg`${plural(free, { one: '# seat left', other: '# seats left' })}`;
}
