import type { ServerEvent, ServerInfo } from '@rok/shared';
import { SERVER_TOPIC } from '../../platform/deploy';
import { publicProcedure, router } from '../../trpc/init';

export const serverRouter = router({
  /** Version and drain state, for screens that compare versions after reconnecting. */
  info: publicProcedure.query(({ ctx }): ServerInfo => ctx.services.deploy.info()),

  /**
   * Deploy news for every screen: `server.hello` on each (re)connect, `server.drain` when a drain
   * starts or ends, and `server.updating` just before the server restarts (the closing socket then
   * ends the subscription).
   */
  watch: publicProcedure.subscription(async function* ({ ctx, signal }): AsyncGenerator<ServerEvent> {
    const { deploy, events } = ctx.services;
    // Registered before the first yield, so changes made meanwhile aren't missed.
    const changes = events.changes(SERVER_TOPIC, signal);
    try {
      yield { type: 'server.hello', server: deploy.info() };
      // Sent: room data on this connection may go out now (rooms.watch waits for it).
      ctx.connection?.helloSent();
      if (deploy.updating) yield { type: 'server.updating' };
      for await (const _ of changes) {
        yield deploy.updating ? { type: 'server.updating' } : { type: 'server.drain', draining: deploy.draining };
      }
    } finally {
      changes.close();
    }
  }),
});
