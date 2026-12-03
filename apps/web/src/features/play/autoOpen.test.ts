import type { SessionSummary } from '@chessdc/shared';
import { describe, expect, it } from 'vitest';
import { gameToOpen } from './autoOpen';

type Game = Pick<SessionSummary, 'id' | 'status' | 'seats'>;

const game = (id: string, userIds: string[], status: Game['status'] = 'active'): Game => ({
  id,
  status,
  seats: userIds.map((u, i) => ({ id: `s${i}`, team: `t${i}`, label: `S${i}`, user: { id: u, name: u, avatarUrl: '' } })),
});

describe('gameToOpen', () => {
  it('never jumps on the first snapshot of a room, even into your own game', () => {
    expect(gameToOpen([game('g1', ['me', 'bob'])], 'me', null, '/play')).toBeNull();
  });

  it('jumps into a game of yours that just appeared', () => {
    expect(gameToOpen([game('old', ['me', 'x']), game('new', ['bob', 'me'])], 'me', new Set(['old']), '/play')).toBe('new');
  });

  it('ignores games without you, games already known, the one on screen and ones that are not active', () => {
    const seen = new Set(['known']);
    expect(gameToOpen([game('other', ['bob', 'carol'])], 'me', seen, '/play')).toBeNull();
    expect(gameToOpen([game('known', ['me', 'bob'])], 'me', seen, '/play')).toBeNull();
    expect(gameToOpen([game('here', ['me', 'bob'])], 'me', seen, '/s/here')).toBeNull();
    expect(gameToOpen([game('done', ['me', 'bob'], 'finished')], 'me', seen, '/play')).toBeNull();
  });
});
