/**
 * Prints every event of a TELEMETRY_STORE=sqlite file as the JSON lines TELEMETRY_STORE=stdout writes
 * (`"stream":"telemetry"`, `ts` = when the server got it), oldest first, for a one-time move into the
 * log store. Read-only: the file is left as it is.
 *
 *   node --import tsx apps/server/scripts/telemetry-export.ts /data/telemetry.db > telemetry.ndjson
 */
import { storedLines } from '../src/modules/telemetry/sink';

const file = process.argv[2];
if (!file) {
  console.error('Usage: telemetry-export.ts <telemetry.db>');
  process.exit(2);
}

let count = 0;
for (const line of storedLines(file)) {
  process.stdout.write(line);
  count += 1;
}
console.error(`Exported ${count} events.`);
