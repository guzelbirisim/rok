import { create } from 'zustand';
import { askForFriends, type DiscordFriend, friendsAccess, readDiscordFriends } from '@/lib/discord';
import { track } from '@/lib/telemetry';
import { trpcClient } from '@/lib/trpc';
import { hashPrefix, splitFriends } from './prefix';

interface DiscordFriendsStore {
  /** 'refused': Discord or the player said no; everything else on the page works without it. */
  status: 'idle' | 'loading' | 'ready' | 'refused';
  /** Friends who play Rok. */
  playerIds: string[];
  /** Friends who don't yet: only ever in this page's memory, never sent anywhere. */
  others: DiscordFriend[];
  /** The Friends page opened: reads the list if Discord allowed it when Rok started. */
  open(): void;
  /** The player wants their friends here: reads the list, or starts Rok over to ask Discord for it. */
  connect(): void;
}

/**
 * The player's Discord friends, in this page's memory only. Discord is asked only after a tap on the Friends page.
 * The server never sees the list: it gets short hash prefixes that thousands of accounts share, answers with the Rok
 * players behind them, and the page keeps the real friends.
 */
export const useDiscordFriends = create<DiscordFriendsStore>()((set, get) => {
  const refused = () => {
    track('friends', { action: 'refused' });
    set({ status: 'refused' });
  };
  const load = async () => {
    set({ status: 'loading' });
    try {
      const friends = await readDiscordFriends();
      const prefixes = [...new Set(await Promise.all(friends.map((f) => hashPrefix(f.id))))];
      const players = prefixes.length > 0 ? await trpcClient.friends.lookup.mutate({ prefixes }) : [];
      track('friends', { action: 'connected' });
      set({ status: 'ready', ...splitFriends(friends, players) });
    } catch (err) {
      console.warn('Discord friends unavailable', err);
      refused();
    }
  };
  return {
    status: 'idle',
    playerIds: [],
    others: [],
    open() {
      if (get().status !== 'idle') return;
      if (friendsAccess() === 'allowed') void load();
      else if (friendsAccess() === 'refused') refused();
    },
    connect() {
      if (get().status === 'loading') return;
      if (friendsAccess() === 'allowed') void load();
      else if (askForFriends()) set({ status: 'loading' });
      else refused();
    },
  };
});

/** Whose statuses to follow: Discord friends once read, else the people you've played with. */
export function useCircleIds(): string[] | null {
  return useDiscordFriends((s) => (s.status === 'ready' ? s.playerIds : null));
}
