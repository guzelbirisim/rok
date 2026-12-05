import { assignRoom } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext } from '../sessions/testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

describe('room experiments', () => {
  it('draws per Activity instance, not per user, server or channel', async () => {
    t.base.discord.addInstance('inst-a', ['1', '2'], { guildId: 'g1', channelId: 'c1' });
    t.base.discord.addInstance('inst-b', ['1', '2'], { guildId: 'g1', channelId: 'c1' });
    const one = await t.signIn('1').join({ kind: 'discord', instanceId: 'inst-a' });
    const before = t.services.rooms.snapshot('d:inst-a')?.experiments;
    expect(before).toEqual(assignRoom('d:inst-a'));
    await t.signIn('2').join({ kind: 'discord', instanceId: 'inst-a' });
    // Player 1's screen, updated for player 2 arriving, carries what player 2 gets.
    expect((await one.snapshots.next()).experiments).toEqual(t.services.rooms.snapshot('d:inst-a')?.experiments);
    expect(t.services.rooms.snapshot('d:inst-a')?.experiments).toEqual(before);
    await t.signIn('1').join({ kind: 'discord', instanceId: 'inst-b' });
    expect(t.services.rooms.snapshot('d:inst-b')?.experiments).toEqual(assignRoom('d:inst-b'));
  });

  it('keeps a website room’s variants when it empties and opens again', async () => {
    const room = { kind: 'web', code: 'ABCD' } as const;
    const first = await t.signIn('1').join(room);
    const before = t.services.rooms.snapshot('w:ABCD')?.experiments;
    await first.leave();
    await t.signIn('2').join(room);
    expect(t.services.rooms.snapshot('w:ABCD')?.experiments).toEqual(before);
    expect(before).toEqual(assignRoom('w:ABCD'));
  });
});
