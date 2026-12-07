import { REACTION_EMOTES, type ReactionArt, type ReactionEmote, STICKER_IDS, type StickerId } from '@rok/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** How many reactions "Recently used" keeps. */
export const RECENT_MAX = 8;

/** A reaction as this device remembers it: only its emote or sticker id, nothing about the game or other players. */
export type RecentKey = `emote:${ReactionEmote}` | `sticker:${StickerId}`;

export const recentKey = (art: ReactionArt): RecentKey => (art.sticker ? `sticker:${art.sticker}` : `emote:${art.emote}`);

/** The reaction a stored key names, or null when it's malformed or no longer exists. */
export function artOf(key: string): ReactionArt | null {
  const [kind, id] = key.split(':');
  if (kind === 'emote' && (REACTION_EMOTES as readonly string[]).includes(id ?? '')) return { emote: id as ReactionEmote };
  if (kind === 'sticker' && (STICKER_IDS as readonly string[]).includes(id ?? '')) return { sticker: id as StickerId };
  return null;
}

/** `list` after sending `art`: newest first, each reaction once, at most RECENT_MAX. */
export function withRecent(list: readonly RecentKey[], art: ReactionArt): RecentKey[] {
  const key = recentKey(art);
  return [key, ...list.filter((k) => k !== key)].slice(0, RECENT_MAX);
}

/** What "Recently used" shows: stored keys that still name a reaction, without stickers `locked` now, each once. */
export function usableRecent(list: readonly string[], locked: (sticker: StickerId) => boolean): ReactionArt[] {
  const seen = new Set<string>();
  const out: ReactionArt[] = [];
  for (const key of list) {
    const art = artOf(key);
    if (!art || seen.has(key) || (art.sticker && locked(art.sticker))) continue;
    seen.add(key);
    out.push(art);
  }
  return out.slice(0, RECENT_MAX);
}

interface RecentStore {
  recent: RecentKey[];
  remember(art: ReactionArt): void;
}

/** The reactions this device sent last, persisted in localStorage like the settings. */
export const useRecentReactions = create<RecentStore>()(
  persist(
    (set) => ({
      recent: [],
      remember: (art) => set((s) => ({ recent: withRecent(s.recent, art) })),
    }),
    {
      name: 'chessdc.recentReactions',
      version: 1,
      partialize: ({ recent }) => ({ recent }),
      // Stored keys may come from an older build: keep only ones that still name a reaction.
      merge: (persisted, current) => {
        const stored = (persisted as { recent?: unknown } | null)?.recent;
        const recent = Array.isArray(stored)
          ? stored.filter((k): k is RecentKey => typeof k === 'string' && artOf(k) !== null).slice(0, RECENT_MAX)
          : [];
        return { ...current, recent };
      },
    },
  ),
);
