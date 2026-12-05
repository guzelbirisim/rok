import type { StickerId } from '@rok/shared';

const files = import.meta.glob<string>('../../assets/stickers/*.svg', { eager: true, query: '?url', import: 'default' });

/** Every sticker's picture: small SVGs, in their own chunk that loads when stickers are first needed (`useStickerArt`). */
export const STICKER_URLS = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.svg'.length), url]),
) as Record<StickerId, string>;
