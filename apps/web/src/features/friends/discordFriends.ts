import { create } from 'zustand';
import { type DiscordFriend, isDiscord, readDiscordFriends } from '@/lib/discord';
import { localStore } from '@/lib/storage';
import { track } from '@/lib/telemetry';
import { trpcClient } from '@/lib/trpc';
import { hashPrefix, splitFriends } from './prefix';

/** This device already shared its friends list once, so opening Friends reads it again without asking. */
const CONNECTED_KEY = 'rok.discordFriends';

interface DiscordFriendsStore {
  /** 'refused': Discord or the player said no; everything else on the page works without it. */
  status: 'idle' | 'loading' | 'ready' | 'refused';
  /** Friends who play Rok. */
  playerIds: string[];
  /** Friends who don't yet: only ever in this page's memory, never sent anywhere. */
  others: DiscordFriend[];
  connect(): Promise<void>;
}

/**
 * The player's Discord friends, in this page's memory only. Discord asks for permission the first time, and only
 * from the Friends page. The server never sees the list: it gets short hash prefixes that thousands of accounts
 * share, answers with the Rok players behind them, and the page keeps the real friends.
 */
export const useDiscordFriends = create<DiscordFriendsStore>()((set, get) => ({
  status: 'idle',
  playerIds: [],
  others: [],
  async connect() {
    if (get().status === 'loading') return;
    set({ status: 'loading' });
    try {
      const friends = await readDiscordFriends();
      const prefixes = [...new Set(await Promise.all(friends.map((f) => hashPrefix(f.id))))];
      const players = prefixes.length > 0 ? await trpcClient.friends.lookup.mutate({ prefixes }) : [];
      localStore.set(CONNECTED_KEY, '1');
      track('friends', { action: 'connected' });
      set({ status: 'ready', ...splitFriends(friends, players) });
    } catch (err) {
      console.warn('Discord friends unavailable', err);
      localStore.remove(CONNECTED_KEY);
      track('friends', { action: 'refused' });
      set({ status: 'refused' });
    }
  },
}));

export const friendsConnectedBefore = (): boolean => isDiscord && localStore.get(CONNECTED_KEY) === '1';

/** Whose statuses to follow: Discord friends once read, else the people you've played with. */
export function useCircleIds(): string[] | null {
  return useDiscordFriends((s) => (s.status === 'ready' ? s.playerIds : null));
}
