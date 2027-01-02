import type { PublicUser } from '@rok/shared';
import { createTestDb } from './db/testing';
import { FakeEngine } from './engine/testing';
import type { Env } from './env';
import { type ActivityInstance, DiscordApi, type DiscordGuild } from './platform/discord';
import { createServices, type ServiceOverrides } from './services';
import { createCallerFactory } from './trpc/init';
import { appRouter } from './trpc/router';

export const testEnv: Env = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: 0,
  TRUST_PROXY_HOPS: 0,
  PUBLIC_URL: 'http://localhost:5173',
  DATA_DIR: '',
  SESSION_SECRET: 'test-secret-test-secret-test-secret!',
  DISCORD_CLIENT_ID: '100',
  DISCORD_CLIENT_SECRET: 'secret',
  DISCORD_BOT_TOKEN: 'bot',
  CHESSCOM_CONTACT: 'tests',
  TELEMETRY_STORE: 'none',
  METRICS_HOST: '127.0.0.1',
  MAINTAINER_IDS: ['99'],
};

/**
 * Discord stand-in: activity instances, servers the bot is in (`guilds`) and public previews
 * (`previews`) are whatever the test puts there; other calls return null.
 */
export class FakeDiscordApi extends DiscordApi {
  readonly instances = new Map<string, ActivityInstance>();
  readonly guilds = new Map<string, DiscordGuild>();
  readonly previews = new Map<string, DiscordGuild>();

  constructor() {
    super(testEnv);
  }

  override async getActivityInstance(instanceId: string): Promise<ActivityInstance | null> {
    return this.instances.get(instanceId) ?? null;
  }

  override async getGuild(guildId: string): Promise<DiscordGuild | null> {
    return this.guilds.get(guildId) ?? null;
  }

  override async getGuildPreview(guildId: string): Promise<DiscordGuild | null> {
    return this.previews.get(guildId) ?? null;
  }

  override async request<T>(): Promise<T | null> {
    return null;
  }

  /** Registers a Discord activity instance with these users in it. */
  addInstance(instanceId: string, userIds: string[], where: { guildId?: string | null; channelId?: string } = {}): void {
    const channelId = where.channelId ?? `chan-${instanceId}`;
    this.instances.set(instanceId, {
      application_id: testEnv.DISCORD_CLIENT_ID,
      instance_id: instanceId,
      launch_id: '1',
      location: {
        id: `gc-${channelId}`,
        kind: 'gc',
        channel_id: channelId,
        guild_id: where.guildId === undefined ? 'guild-1' : where.guildId,
      },
      users: userIds,
    });
  }
}

const createCaller = createCallerFactory(appRouter);
export type TestApi = ReturnType<typeof createCaller>;

/** Pulls subscription events one at a time; `next()` throws if the stream has ended. */
export function feed<T>(iterable: AsyncIterable<T>): { next(): Promise<T> } {
  const it = iterable[Symbol.asyncIterator]();
  return {
    async next() {
      const r = await it.next();
      if (r.done) throw new Error('Subscription ended');
      return r.value as T;
    },
  };
}

export interface TestUser {
  user: PublicUser;
  api: TestApi;
  /**
   * A caller whose subscriptions stop when `signal` aborts, like a client disconnecting.
   * (The tRPC WebSocket server aborts the same signal; `iterator.return()` alone waits for the next event.)
   */
  connect(signal: AbortSignal): TestApi;
}

/** Services on an in-memory database plus tRPC callers acting as given users. */
export async function createTestContext(overrides: Pick<ServiceOverrides, 'engine'> = {}) {
  const database = await createTestDb();
  const discord = new FakeDiscordApi();
  // Grace 0: empty rooms close and users go offline on the next tick, which keeps tests fast.
  // The engine defaults to a fake that plays the first legal move; pass a real or scripted one if needed.
  const services = createServices(testEnv, database, {
    discord,
    roomGraceMs: 0,
    roomThrottleMs: () => 0,
    engine: overrides.engine ?? new FakeEngine(),
  });

  return {
    services,
    discord,
    anon: createCaller({ user: null, services }),
    /** Creates (or updates) a user and returns callers acting as them. */
    signIn(id: string, name = `user${id}`): TestUser {
      const user = services.users.upsertFromDiscord({ id, username: name, global_name: name, avatar: null });
      return { user, api: createCaller({ user, services }), connect: (signal) => createCaller({ user, services }, { signal }) };
    },
    close(): void {
      // Session timers (the heartbeat), the next Open Arena's start and community lookups write to the database: they stop before it closes.
      services.openArena.stop();
      services.tournaments.stop();
      services.matchmaking.stop();
      services.presence.stop();
      services.safety.stop();
      services.sessions.stop();
      services.communities.stop();
      database.sqlite.close();
    },
  };
}

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;
