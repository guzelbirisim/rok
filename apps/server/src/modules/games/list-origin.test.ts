import { START_FEN } from '@chessdc/rules';
import type { GameOrigin } from '@chessdc/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext, type TestUser } from '../../testing';

let t: TestContext;
let alice: TestUser;

beforeEach(async () => {
  t = await createTestContext();
  alice = t.signIn('1', 'alice');
});

afterEach(() => t.close());

function record(origin: GameOrigin, endedAt: number): string {
  return t.services.games.record({
    mode: 'standard',
    origin,
    white: { kind: 'user', user: alice.user },
    black: { kind: 'ai', level: 1 },
    timeControl: null,
    initialFen: START_FEN,
    moves: [],
    moveTimes: null,
    result: '1-0',
    termination: 'resign',
    source: null,
    sessionId: null,
    guildId: null,
    createdAt: endedAt,
    endedAt,
  }).id;
}

describe('games.list origin filter', () => {
  it('pages through one origin only, with ties on endedAt', async () => {
    const live = [record('live', 300), record('live', 200), record('live', 200)];
    record('computer', 250);
    record('import', 100);

    const first = await alice.api.games.list({ origin: 'live', limit: 2 });
    const second = await alice.api.games.list({ origin: 'live', limit: 2, cursor: first.nextCursor! });
    const ids = [...first.items, ...second.items].map((g) => g.id);
    expect(ids.sort()).toEqual([...live].sort());
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].every((g) => g.origin === 'live')).toBe(true);

    expect((await alice.api.games.list({ origin: 'computer' })).items).toHaveLength(1);
    expect((await alice.api.games.list({})).items).toHaveLength(5);
    await expect(alice.api.games.list({ origin: 'bogus' as GameOrigin })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
