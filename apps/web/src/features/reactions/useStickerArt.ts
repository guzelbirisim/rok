import type { StickerId } from '@rok/shared';
import { type ComponentType, useEffect, useState } from 'react';

/** Each sticker's art: a picture's URL, or an animated character drawn in code. */
export interface StickerArt {
  urls: Partial<Record<StickerId, string>>;
  characters: Partial<Record<StickerId, ComponentType>>;
}
let loaded: StickerArt | null = null;
let loading: Promise<StickerArt> | null = null;

function load(): Promise<StickerArt> {
  loading ??= import('./stickerArt').then(
    (m) => {
      loaded = m.STICKER_ART;
      return loaded;
    },
    (err: unknown) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}

/** The sticker art, or null until its chunk has loaded; `want` starts loading it. */
export function useStickerArt(want: boolean): StickerArt | null {
  const [art, setArt] = useState(loaded);
  useEffect(() => {
    if (!want || art) return;
    let live = true;
    load()
      .then((next) => live && setArt(next))
      .catch((err: unknown) => console.warn('Stickers unavailable', err));
    return () => {
      live = false;
    };
  }, [want, art]);
  return art;
}
