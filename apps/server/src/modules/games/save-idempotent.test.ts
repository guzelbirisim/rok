import type { SaveGameInput } from '@chessdc/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from '../../testing';

let t: TestContext;

beforeEach(async () => {
  t = await createTestContext();
});

afterEach(() => t.close());

const computerGame = (clientId?: string): SaveGameInput => ({
  origin: 'computer',
  pgn: '[Result "0-1"]\n\n1. e4 e5 0-1',
  white: { kind: 'me' },
  black: { kind: 'ai', level: 2 },
  termination: 'resign',
  clientId,
});

describe('games.save with a client id', () => {
  it('stores a retried save once and returns the first record', async () => {
    const { api } = t.signIn('1', 'alice');
    const first = await api.games.save(computerGame('game-abc12345'));
    const again = await api.games.save(computerGame('game-abc12345'));
    expect(again.id).toBe(first.id);
    expect((await api.games.list({})).items.map((g) => g.id)).toEqual([first.id]);
  });

  it('keeps games with other ids, from other accounts, or without an id apart', async () => {
    const alice = t.signIn('1', 'alice');
    const bob = t.signIn('2', 'bob');
    const a = await alice.api.games.save(computerGame('game-abc12345'));
    const b = await bob.api.games.save(computerGame('game-abc12345'));
    const c = await alice.api.games.save(computerGame('game-xyz98765'));
    const d = await alice.api.games.save(computerGame());
    const e = await alice.api.games.save(computerGame());
    expect(new Set([a.id, b.id, c.id, d.id, e.id]).size).toBe(5);
  });
});
