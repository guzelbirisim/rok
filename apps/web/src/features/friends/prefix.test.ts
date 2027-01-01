import { createHash } from 'node:crypto';
import { FRIEND_PREFIX_CHARS, friendLookupSchema } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { hashPrefix, splitFriends } from './prefix';

describe('finding friends who play', () => {
  it('hashes ids the way the server indexes its players', async () => {
    for (const id of ['80351110224678912', 'dev-alice']) {
      const prefix = await hashPrefix(id);
      expect(prefix).toBe(createHash('sha256').update(id).digest('hex').slice(0, FRIEND_PREFIX_CHARS));
      expect(friendLookupSchema.safeParse({ prefixes: [prefix] }).success).toBe(true);
    }
  });

  it('keeps real friends and drops strangers behind the same prefix', () => {
    const friends = [
      { id: '1', name: 'Zoe' },
      { id: '2', name: 'bob' },
      { id: '3', name: 'Ann' },
    ];
    expect(splitFriends(friends, ['2', 'stranger'])).toEqual({
      playerIds: ['2'],
      others: [
        { id: '3', name: 'Ann' },
        { id: '1', name: 'Zoe' },
      ],
    });
  });
});
