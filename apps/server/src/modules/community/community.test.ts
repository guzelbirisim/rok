import { afterEach, describe, expect, it } from 'vitest';
import { DiscordApi, DiscordApiError } from '../../platform/discord';
import { createTestContext, type TestContext, testEnv } from '../../testing';
import { ROK_GUILD_ID } from '../announcements/service';
import { CommunityMembershipService, MEMBER_TTL_MS, NOT_MEMBER_TTL_MS } from './service';

/** Discord as `request` sees it: a member object (200), null (404) or an error, by user id. */
class ScriptedDiscord extends DiscordApi {
  answers = new Map<string, 'member' | '404' | 'error'>();
  calls: string[] = [];

  constructor() {
    super(testEnv);
  }

  override async request<T>(path: string): Promise<T | null> {
    this.calls.push(path);
    const userId = path.slice(path.lastIndexOf('/') + 1);
    const answer = this.answers.get(userId) ?? '404';
    if (answer === 'error') throw new DiscordApiError(500, 'Discord GET /guilds/:id/members/:id failed: 500');
    return answer === 'member' ? ({ user: { id: userId }, roles: [] } as T) : null;
  }
}

/** Discord user ids (snowflakes). */
const ID = {
  a: '100000000000000001',
  b: '100000000000000002',
  c: '100000000000000003',
  d: '100000000000000004',
  m: '100000000000000005',
  n: '100000000000000006',
  e: '100000000000000007',
};

function setup() {
  const clock = { t: 1_000_000, now: () => clock.t };
  const discord = new ScriptedDiscord();
  return { clock, discord, service: new CommunityMembershipService({ discord, time: clock }) };
}

describe('community membership', () => {
  it('maps a member (200), a stranger (404) and a failure to member, not_member and unknown', async () => {
    const { discord, service } = setup();
    discord.answers.set(ID.a, 'member');
    discord.answers.set(ID.c, 'error');
    expect(await service.membership(ID.a)).toBe('member');
    expect(await service.membership(ID.b)).toBe('not_member');
    expect(await service.membership(ID.c)).toBe('unknown');
    expect(discord.calls[0]).toBe(`/guilds/${ROK_GUILD_ID}/members/${ID.a}`);
  });

  it('answers not_member for ids Discord could never know, without asking', async () => {
    const { discord, service } = setup();
    expect(await service.membership('dev-alice')).toBe('not_member');
    expect(discord.calls).toEqual([]);
  });

  it('keeps members for 10 minutes and strangers for 2, and never keeps a failure', async () => {
    const { clock, discord, service } = setup();
    discord.answers.set(ID.m, 'member');
    discord.answers.set(ID.e, 'error');
    await service.membership(ID.m);
    await service.membership(ID.n);
    await service.membership(ID.e);
    expect(discord.calls).toHaveLength(3);

    // A fresh join shows up once the stranger's answer runs out.
    discord.answers.set(ID.n, 'member');
    discord.answers.set(ID.e, 'member');
    clock.t += NOT_MEMBER_TTL_MS - 1;
    expect(await service.membership(ID.n)).toBe('not_member');
    expect(await service.membership(ID.e)).toBe('member');
    clock.t += 1;
    expect(await service.membership(ID.n)).toBe('member');
    expect(await service.membership(ID.m)).toBe('member');
    expect(discord.calls).toHaveLength(5);

    discord.answers.set(ID.m, '404');
    clock.t += MEMBER_TTL_MS - NOT_MEMBER_TTL_MS;
    expect(await service.membership(ID.m)).toBe('not_member');
  });

  it('asks Discord once for calls that come together', async () => {
    const { discord, service } = setup();
    expect(await Promise.all([service.membership(ID.d), service.membership(ID.d)])).toEqual(['not_member', 'not_member']);
    expect(discord.calls).toHaveLength(1);
  });

  describe('through the API', () => {
    let ctx: TestContext;
    afterEach(() => ctx.close());

    it('answers the signed-in player and turns away strangers and floods', async () => {
      ctx = await createTestContext();
      await expect(ctx.anon.community.membership()).rejects.toThrow('Sign in first');
      const alice = ctx.signIn(ID.a);
      expect(await alice.api.community.membership()).toBe('not_member');
      for (let i = 1; i < 20; i++) await alice.api.community.membership();
      await expect(alice.api.community.membership()).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    });
  });
});
