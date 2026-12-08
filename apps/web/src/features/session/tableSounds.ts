import { useEffect, useRef } from 'react';
import { playSound } from '@/lib/sound';
import { type Table, tableChange } from './tableChange';

/** A player whose page drops this long is heard as gone; a reload or a network blip comes back sooner. */
const LEFT_GRACE_MS = 4000;

/** Sounds for the table around the board: the game starting, a player joining your table, an opponent leaving mid-game. */
export function useTableSounds(session: Table): void {
  const before = useRef(session);
  const latest = useRef(session);
  latest.current = session;
  const timers = useRef(new Set<number>());

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) window.clearTimeout(timer);
      pending.clear();
    };
  }, []);

  useEffect(() => {
    const change = tableChange(before.current, session);
    before.current = session;
    if (!change) return;
    if ('sound' in change) {
      playSound(change.sound);
      return;
    }
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      const now = latest.current;
      const gone = now.id === session.id && now.status === 'active' && now.seats.some((s) => change.dropped.includes(s.id) && !s.connected);
      if (gone) playSound('left');
    }, LEFT_GRACE_MS);
    timers.current.add(timer);
  }, [session]);
}
