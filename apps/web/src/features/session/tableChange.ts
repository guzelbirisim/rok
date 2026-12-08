import type { SessionView } from '@rok/shared';

export type Table = Pick<SessionView, 'id' | 'status' | 'seats' | 'yourSeats'>;

/**
 * What changed at the table between two snapshots of one game, for a seated viewer: it started,
 * another player sat down while it waits, or other players' pages dropped (their seat ids).
 */
export function tableChange(before: Table, now: Table): { sound: 'gameStart' | 'joined' } | { dropped: string[] } | null {
  if (before.id !== now.id || now.yourSeats.length === 0) return null;
  if (before.status === 'waiting' && now.status === 'active') return { sound: 'gameStart' };
  const others = (t: Table) => t.seats.filter((s) => s.user && !t.yourSeats.includes(s.id));
  if (now.status === 'waiting') return others(now).length > others(before).length ? { sound: 'joined' } : null;
  if (now.status !== 'active' || before.status !== 'active') return null;
  const dropped = others(now)
    .filter((s) => !s.connected && before.seats.some((b) => b.id === s.id && b.user?.id === s.user?.id && b.connected))
    .map((s) => s.id);
  return dropped.length > 0 ? { dropped } : null;
}
