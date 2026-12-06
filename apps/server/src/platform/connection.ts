import { setTimeout as sleep } from 'node:timers/promises';
import type { WebSocket } from 'ws';
import { metrics } from './metrics';

/** A feed waits while its socket has more than this queued for a slow client, then sends what's newest. */
export const BACKPRESSURE_BYTES = 256 * 1024;
/** Room data waits at most this long for the connection's `server.hello` (a client that never asks gets it anyway). */
export const HELLO_WAIT_MS = 1_000;
const DRAIN_POLL_MS = 50;

/** `{"id":12,` at the start of every tRPC reply: which call it answers. */
const REPLY_ID = /^\{"id":(-?\d+|"(?:[^"\\]|\\.)*")/;

interface Request {
  id?: unknown;
  method?: unknown;
  params?: { path?: unknown };
}

/**
 * What the subscriptions of one WebSocket share. Pages hold several feeds on one socket: room data waits for
 * `server.hello`, so an old page always learns it must reload before it sees data shaped by a newer server, and
 * every feed holds back while the socket can't keep up, so a slow phone gets fewer, fresher messages instead
 * of a queue that grows in server memory.
 */
export class Connection {
  private readonly socket: WebSocket;
  private readonly hello = Promise.withResolvers<void>();
  /** Call id → procedure, for the send metrics. */
  private readonly paths = new Map<string, string>();

  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.on('message', (raw) => this.track(raw.toString()));
    const send = socket.send.bind(socket);
    socket.send = ((data: string | Buffer, ...rest: unknown[]) => {
      const text = typeof data === 'string' ? data : '';
      const id = REPLY_ID.exec(text)?.[1];
      metrics.wsSent((id && this.paths.get(id)) || 'other', typeof data === 'string' ? Buffer.byteLength(data) : data.length);
      return (send as (...args: unknown[]) => void)(data, ...rest);
    }) as WebSocket['send'];
  }

  /** `server.watch` sent its hello on this connection. */
  helloSent(): void {
    this.hello.resolve();
  }

  /** Until this connection's `server.hello` went out, or HELLO_WAIT_MS. */
  async afterHello(signal: AbortSignal | undefined): Promise<void> {
    await Promise.race([this.hello.promise, sleep(HELLO_WAIT_MS, undefined, { signal }).catch(() => undefined)]);
  }

  /** Until the socket's queue is under BACKPRESSURE_BYTES (or it closed, or `signal` aborted). */
  async writable(signal: AbortSignal | undefined): Promise<void> {
    while (this.socket.bufferedAmount > BACKPRESSURE_BYTES && this.socket.readyState === this.socket.OPEN && !signal?.aborted) {
      await sleep(DRAIN_POLL_MS, undefined, { signal }).catch(() => undefined);
    }
  }

  get buffered(): number {
    return this.socket.bufferedAmount;
  }

  private track(text: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return;
    }
    for (const msg of Array.isArray(parsed) ? parsed : [parsed]) {
      if (!msg || typeof msg !== 'object') continue;
      const { id, method, params } = msg as Request;
      if (typeof id !== 'number' && typeof id !== 'string') continue;
      const key = typeof id === 'number' ? String(id) : JSON.stringify(id);
      if (method === 'subscription.stop') this.paths.delete(key);
      else if (typeof params?.path === 'string') this.paths.set(key, params.path);
    }
  }
}

const connections = new WeakMap<WebSocket, Connection>();

/**
 * The Connection of a socket, made on first use. app.ts asks as each socket opens, before its first message,
 * so the send metrics know every call; the tRPC context then finds the same one.
 */
export function connectionOf(socket: WebSocket): Connection {
  let connection = connections.get(socket);
  if (!connection) {
    connection = new Connection(socket);
    connections.set(socket, connection);
  }
  return connection;
}
