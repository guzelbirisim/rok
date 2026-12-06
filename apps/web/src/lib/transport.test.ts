import { createTRPCClient, createWSClient, retryLink, type TRPCLink, wsLink } from '@trpc/client';
import { initTRPC, TRPCError } from '@trpc/server';
import { applyWSSHandler } from '@trpc/server/adapters/ws';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocketServer } from 'ws';
import { transportRetry } from './transport';

// Real sockets against a real tRPC server: the bug is a race inside the socket client, which fake timers can't drive.

const t = initTRPC.context<{ token: string | null }>().create();
let refusals = 0;
const router = t.router({
  /** Says who the socket belongs to, then stays open like `rooms.watch`. */
  whoami: t.procedure.subscription(async function* ({ ctx, signal }) {
    yield ctx.token;
    const { promise, resolve } = Promise.withResolvers<void>();
    signal?.addEventListener('abort', () => resolve());
    await promise;
  }),
  /** A room the player isn't in. */
  refuse: t.procedure.subscription(async function* () {
    refusals++;
    yield* [];
    throw new TRPCError({ code: 'FORBIDDEN', message: 'You are not in this room' });
  }),
});

let wss: WebSocketServer;
let url = '';
beforeAll(() => {
  // Accepts sockets slowly, like Discord's proxy for an Activity in a DM: sign-in can finish before the socket opens.
  wss = new WebSocketServer({ port: 0, verifyClient: (_info, accept) => void setTimeout(() => accept(true), 200) });
  applyWSSHandler({ wss, router, createContext: ({ info }) => ({ token: (info.connectionParams?.token as string | undefined) ?? null }) });
  url = `ws://localhost:${(wss.address() as { port: number }).port}`;
});
afterAll(() => wss.close());

function connect(retry: boolean) {
  let token: string | null = null;
  const socket = createWSClient({ url, connectionParams: () => (token ? { token } : {}), lazy: { enabled: true, closeMs: 5000 } });
  const links: TRPCLink<typeof router>[] = [wsLink({ client: socket })];
  if (retry) links.unshift(retryLink(transportRetry));
  const client = createTRPCClient<typeof router>({ links });
  const seen: (string | null)[] = [];
  const errors: string[] = [];
  const watch = () => client.whoami.subscribe(undefined, { onData: (who) => seen.push(who), onError: (e) => errors.push(e.message) });
  return {
    socket,
    client,
    seen,
    errors,
    watch,
    signIn: (as: string) => {
      token = as;
    },
  };
}

describe('subscriptions across a sign-in', () => {
  it('connect as the new user when they start while the sign-in closes a socket that is still opening', async () => {
    const app = connect(true);
    const anonymous = app.watch();
    app.signIn('alice');
    // What a sign-in did on a slow launch: close the opening socket, and the room subscribes in the same moment.
    void app.socket.close();
    anonymous.unsubscribe();
    const room = app.watch();
    await vi.waitFor(() => expect(app.seen).toContain('alice'), { timeout: 5000 });
    expect(app.errors).toEqual([]);
    room.unsubscribe();
    await app.socket.close();
  });

  it('need no retry when they start after the close finished, as setAuthToken makes the session wait', async () => {
    const app = connect(false);
    const anonymous = app.watch();
    app.signIn('alice');
    await app.socket.close();
    anonymous.unsubscribe();
    const room = app.watch();
    await vi.waitFor(() => expect(app.seen).toEqual(['alice']), { timeout: 5000 });
    expect(app.errors).toEqual([]);
    room.unsubscribe();
    await app.socket.close();
  });

  it("still report the server's own refusal, once", async () => {
    const app = connect(true);
    const errors: string[] = [];
    const sub = app.client.refuse.subscribe(undefined, { onError: (e) => errors.push(e.message) });
    await vi.waitFor(() => expect(errors).toEqual(['You are not in this room']), { timeout: 5000 });
    expect(refusals).toBe(1);
    sub.unsubscribe();
    await app.socket.close();
  });
});
