import { useEffect, useState } from 'react';
import { playSound } from '@/lib/sound';
import { secondsLeft } from '../session/flagPending';
import { useSeatContext } from '../session/Seat';

/** Whole seconds until the server time `deadlineAt`, ticking on this device; null without a deadline. */
export function useCountdown(deadlineAt: number | null): number | null {
  const { session, receivedAt, offset } = useSeatContext();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadlineAt === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [deadlineAt]);
  return deadlineAt === null ? null : secondsLeft(deadlineAt, session.serverNow, receivedAt, offset, now);
}

/** A tick for each of the last five seconds, while the countdown is the viewer's to beat (their move, their draft). */
export function useCountdownTicks(seconds: number | null, yours: boolean): void {
  useEffect(() => {
    if (yours && seconds !== null && seconds > 0 && seconds <= 5) playSound('tick');
  }, [seconds, yours]);
}
