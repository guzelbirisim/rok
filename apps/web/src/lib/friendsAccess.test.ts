import { expect, it, vi } from 'vitest';
import { askWithFriends } from './friendsAccess';

it('asks for the friends list only when wanted, and a no never stands in the way of signing in', async () => {
  const yes = vi.fn(async (withFriends: boolean) => (withFriends ? 'both' : 'plain'));
  expect(await askWithFriends(yes, false)).toEqual({ answer: 'plain', friends: 'unasked' });
  expect(await askWithFriends(yes, true)).toEqual({ answer: 'both', friends: 'allowed' });
  expect(yes.mock.calls).toEqual([[false], [true]]);

  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const no = vi.fn(async (withFriends: boolean) => {
    if (withFriends) throw new Error('access denied');
    return 'plain';
  });
  expect(await askWithFriends(no, true)).toEqual({ answer: 'plain', friends: 'refused' });
  // Without the list too: that's sign-in itself failing.
  const down = async () => Promise.reject(new Error('no'));
  await expect(askWithFriends(down, true)).rejects.toThrow('no');
});
