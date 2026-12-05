import type { StickerId } from '@rok/shared';
import { useEffect, useState } from 'react';

/** Each sticker's picture URL. */
export type StickerUrls = Record<StickerId, string>;
let urls: StickerUrls | null = null;
let loading: Promise<StickerUrls> | null = null;

function load(): Promise<StickerUrls> {
  loading ??= import('./stickerArt').then(
    (m) => {
      urls = m.STICKER_URLS;
      return urls;
    },
    (err: unknown) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}

/** The sticker pictures, or null until their chunk has loaded; `want` starts loading it. */
export function useStickerArt(want: boolean): StickerUrls | null {
  const [art, setArt] = useState(urls);
  useEffect(() => {
    if (!want || art) return;
    let live = true;
    load()
      .then((loaded) => live && setArt(loaded))
      .catch((err: unknown) => console.warn('Stickers unavailable', err));
    return () => {
      live = false;
    };
  }, [want, art]);
  return art;
}
