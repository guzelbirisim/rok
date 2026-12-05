import type { ReactionArt } from '@rok/shared';
import { illustrations } from '@/assets/illustrations';
import { cn } from '@/lib/utils';
import { EMOTES } from './emotes';
import type { StickerUrls } from './useStickerArt';

/** An emote's or a sticker's picture, filling its box. A sticker stays empty until its art has loaded. */
export function ReactionPicture({ art, stickers, className }: { art: ReactionArt; stickers: StickerUrls | null; className?: string }) {
  const src = art.sticker ? stickers?.[art.sticker] : illustrations[EMOTES[art.emote].art];
  if (!src) return <span className={cn('block size-full', className)} />;
  return <img src={src} alt="" draggable={false} className={cn('size-full select-none object-contain', className)} />;
}
