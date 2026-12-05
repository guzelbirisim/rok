import { motion } from 'motion/react';
import { ReactionPicture } from './ReactionPicture';
import { FLOAT_MS, useReactions } from './ReactionsProvider';
import { useStickerArt } from './useStickerArt';

/** Most reactions the corner shows at once. */
const CORNER_MAX = 3;

/**
 * Picture-in-picture: the latest reactions (stickers too) as tiny pictures in the bottom right corner, beside
 * the board's info column, never over the board. No names, no flight, no spots.
 */
export function ReactionCorner() {
  const reactions = useReactions();
  const shown = reactions?.on ? reactions.shown.slice(-CORNER_MAX) : [];
  const art = useStickerArt(shown.some((r) => r.sticker));
  if (shown.length === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed right-1.5 bottom-1.5 z-20 flex gap-0.5">
      {shown.map((r) => (
        <motion.div
          key={r.id}
          className="size-6 drop-shadow-[0_2px_2px_rgb(0_0_0/0.4)]"
          animate={{ opacity: [0, 1, 1, 0] }}
          transition={{ duration: FLOAT_MS / 1000, times: [0, 0.1, 0.8, 1] }}
        >
          <ReactionPicture art={r} stickers={art} />
        </motion.div>
      ))}
    </div>
  );
}
