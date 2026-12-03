/**
 * Worker thread hosting one Stockfish instance (lite, single-threaded WASM build).
 * Protocol: the parent posts UCI command strings; every line of engine output is posted back.
 * Loaded directly by Node (type stripping), so it imports only Node built-ins.
 */
import { createRequire } from 'node:module';
import { parentPort } from 'node:worker_threads';

interface StockfishInstance {
  processCommand(command: string): void;
}
type StockfishFactory = (flavor: string, onLine: (output: string) => void) => StockfishInstance;

const port = parentPort;
if (!port) throw new Error('worker.ts must run in a worker thread');

const require = createRequire(import.meta.url);
const createStockfish = require('stockfish') as StockfishFactory;
const engine = createStockfish('lite-single', (output) => {
  for (const line of output.split('\n')) if (line) port.postMessage(line);
});
port.on('message', (command: string) => engine.processCommand(command));
