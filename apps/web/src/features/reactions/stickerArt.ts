import type { StickerId } from '@rok/shared';
import { CHARACTERS } from '@/assets/characters';
import type { StickerArt } from './useStickerArt';

const files = import.meta.glob<string>('../../assets/stickers/*.svg', { eager: true, query: '?url', import: 'default' });

/** All the sticker art, in its own chunk that loads when stickers are first needed (`useStickerArt`). */
export const STICKER_ART: StickerArt = {
  urls: Object.fromEntries(
    Object.entries(files).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.svg'.length), url]),
  ) as Partial<Record<StickerId, string>>,
  characters: CHARACTERS,
};
