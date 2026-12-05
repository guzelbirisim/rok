import { START_FEN } from '@rok/rules';
import type { ModeSetup } from '@rok/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLiveTestContext, type LiveTestContext, ROOM } from '../../sessions/testing';

let t: LiveTestContext;

beforeEach(async () => {
  t = await createLiveTestContext();
});

afterEach(() => t.close());

describe('Vote chess, retired', () => {
  it('no longer opens tables', async () => {
    const ann = t.signIn('1', 'ann');
    await ann.join();
    const setup = { mode: 'vote', config: { opponent: 'team', engineLevel: 3, voteSeconds: 30 } } as unknown as ModeSetup;
    await expect(ann.api.sessions.create({ room: ROOM, setup })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('keeps old games in history and replay', async () => {
    const ann = t.signIn('1', 'ann');
    const bob = t.signIn('2', 'bob');
    const { id } = t.services.games.record({
      mode: 'vote',
      origin: 'live',
      white: { kind: 'user', user: ann.user },
      black: { kind: 'user', user: bob.user },
      timeControl: null,
      initialFen: START_FEN,
      moves: ['e4', 'e5'],
      moveTimes: null,
      result: '0-1',
      termination: 'resign',
      source: null,
      sessionId: 'old-vote',
      guildId: null,
      createdAt: 100,
      endedAt: 200,
    });

    const listed = (await ann.api.games.list({})).items;
    expect(listed.map((g) => [g.id, g.mode])).toEqual([[id, 'vote']]);
    const game = await ann.api.games.get({ id });
    expect(game).toMatchObject({ mode: 'vote', moves: ['e4', 'e5'], result: '0-1' });
  });
});
