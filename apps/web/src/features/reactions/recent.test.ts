import { describe, expect, it } from 'vitest';
import { RECENT_MAX, type RecentKey, usableRecent, withRecent } from './recent';

describe('recently used reactions', () => {
  it('puts the newest first and keeps each reaction once', () => {
    let list: RecentKey[] = [];
    list = withRecent(list, { emote: 'clap' });
    list = withRecent(list, { sticker: 'rokLaugh' });
    list = withRecent(list, { emote: 'clap' });
    expect(list).toEqual(['emote:clap', 'sticker:rokLaugh']);
  });

  it('keeps an emote and a sticker with the same id apart', () => {
    expect(withRecent(withRecent([], { emote: 'gg' }), { sticker: 'gg' })).toEqual(['sticker:gg', 'emote:gg']);
  });

  it('drops the oldest past the cap', () => {
    const emotes = ['tomato', 'clap', 'laugh', 'wow', 'fire', 'heart', 'gg', 'crown'] as const;
    let list: RecentKey[] = [];
    for (const emote of emotes) list = withRecent(list, { emote });
    list = withRecent(list, { sticker: 'pawnCry' });
    expect(list).toHaveLength(RECENT_MAX);
    expect(list[0]).toBe('sticker:pawnCry');
    expect(list).not.toContain('emote:tomato');
  });

  it('shows only reactions that still exist and stickers that are unlocked, in order', () => {
    const stored = ['sticker:brilliant', 'emote:fire', 'sticker:gone', 'emote:fire', 'nonsense', 'sticker:rokNice'];
    const locked = (sticker: string) => sticker === 'brilliant';
    expect(usableRecent(stored, locked)).toEqual([{ emote: 'fire' }, { sticker: 'rokNice' }]);
  });
});
