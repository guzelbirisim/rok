/**
 * A scripted UCI worker for EnginePool tests. `go` answers `bestmove <fen>`, so each result names
 * its request. Special positions: "crash" exits the thread, "hang" waits for `stop`, "slow" answers after 30 ms.
 */
import { parentPort } from 'node:worker_threads';

const port = parentPort;
if (!port) throw new Error('testing-worker.ts must run in a worker thread');

let fen = '';
let hanging = false;

function answer(): void {
  port?.postMessage(`info depth 1 score cp 7 pv ${fen}`);
  port?.postMessage(`bestmove ${fen}`);
}

port.on('message', (command: string) => {
  if (command === 'uci') port.postMessage('uciok');
  else if (command === 'isready') port.postMessage('readyok');
  else if (command.startsWith('position fen ')) fen = command.split(' ')[2] ?? '';
  else if (command === 'stop' && hanging) {
    hanging = false;
    answer();
  } else if (command.startsWith('go')) {
    if (fen === 'crash') process.exit(3);
    else if (fen === 'hang') hanging = true;
    else if (fen === 'slow') setTimeout(answer, 30);
    else answer();
  }
});
