/**
 * Server clock readings arrive late by however long the view spent in transit. We can't measure
 * one-way delay, but the smallest (receivedAt - serverNow) seen so far is the device clock skew plus
 * the fastest delivery; anything above it is extra delay a running clock already spent.
 */
export function nextClockOffset(previous: number | null, receivedAt: number, serverNow: number): number {
  const lag = receivedAt - serverNow;
  return previous === null ? lag : Math.min(previous, lag);
}

/** Time left on a clock at the moment its view arrived, given the offset from `nextClockOffset`. */
export function clockAtReceipt(remainingMs: number, running: boolean, receivedAt: number, serverNow: number, offset: number): number {
  if (!running) return remainingMs;
  return Math.max(0, remainingMs - Math.max(0, receivedAt - serverNow - offset));
}
