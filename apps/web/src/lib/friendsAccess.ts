/** What Discord said about the friends list in this launch; 'unasked' when the player hasn't chosen to share it. */
export type FriendsAccess = 'unasked' | 'allowed' | 'refused';

/**
 * Sign-in's question to Discord, with the friends list on top when it's `wanted`. A no to that (from the player, or
 * from Discord while the app may not read friends) asks again without it, so it can never keep anyone from signing in.
 */
export async function askWithFriends<T>(
  ask: (withFriends: boolean) => Promise<T>,
  wanted: boolean,
): Promise<{ answer: T; friends: FriendsAccess }> {
  if (!wanted) return { answer: await ask(false), friends: 'unasked' };
  try {
    return { answer: await ask(true), friends: 'allowed' };
  } catch (err) {
    console.warn('Discord did not share the friends list', err);
    return { answer: await ask(false), friends: 'refused' };
  }
}
