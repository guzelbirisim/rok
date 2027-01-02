import type { TimeSource } from '../sessions/time';
import { captureError } from './errors';

const DAY_MS = 24 * 60 * 60_000;

/** Runs `job` now and every 24 hours (housekeeping like forgetting old rows). Returns a function that stops it. */
export function everyDay(time: TimeSource, name: string, job: () => void): () => void {
  let timer: unknown;
  const run = () => {
    timer = time.setTimeout(run, DAY_MS);
    try {
      job();
    } catch (err) {
      console.error(`Daily job ${name} failed`, err);
      captureError(err, { job: name });
    }
  };
  run();
  return () => time.clearTimeout(timer);
}
