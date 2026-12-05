import { motion } from 'motion/react';
import { illustrations } from '@/assets/illustrations';
import { EMOTES } from './emotes';
import { FLOAT_MS, useReactions } from './ReactionsProvider';

/** Most emotes the corner shows at once. */
const CORNER_MAX = 3;

/**
 * Picture-in-picture: the latest reactions as tiny emotes in the bottom right corner, beside the
 * board's info column, never over the board. No names, no flight.
 */
export function ReactionCorner() {
  const reactions = useReactions();
  if (!reactions?.on || reactions.shown.length === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed right-1.5 bottom-1.5 z-20 flex gap-0.5">
      {reactions.shown.slice(-CORNER_MAX).map((r) => (
        <motion.img
          key={r.id}
          src={illustrations[EMOTES[r.emote].art]}
          alt=""
          draggable={false}
          className="size-6 select-none object-contain drop-shadow-[0_2px_2px_rgb(0_0_0/0.4)]"
          animate={{ opacity: [0, 1, 1, 0] }}
          transition={{ duration: FLOAT_MS / 1000, times: [0, 0.1, 0.8, 1] }}
        />
      ))}
    </div>
  );
}
