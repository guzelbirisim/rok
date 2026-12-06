import { Trans } from '@lingui/react/macro';
import { motion, type Transition, useReducedMotion } from 'motion/react';
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { tintStyle } from '@/ui/kit/tints';
import { useSeatContext } from '../session/Seat';
import { AimLayer } from './AimLayer';
import { type Box, squaresBox } from './boardBox';
import { type BoardTurns, type Landing, landingOf, motionOf, type Spot } from './placement';
import { ReactionPicture } from './ReactionPicture';
import { FLOAT_MS, type ShownReaction, STICKER_MS, THROW_MS, useReactions } from './ReactionsProvider';
import { type StickerUrls, useStickerArt } from './useStickerArt';

/**
 * The board with reactions playing on it and on its frame. Always wraps the board (switching reactions off
 * must not remount it). `turns` is how the board is drawn on this screen; without it reactions stay on the
 * frame. The overlay ignores the pointer and reaches 12px past the board, so a reaction on the frame only
 * touches the outer squares; it stays inside the page's padding, so nothing scrolls sideways.
 */
export function ReactionBoard({ turns, children }: { turns?: BoardTurns; children: ReactNode }) {
  const reactions = useReactions();
  const box = useRef<HTMLDivElement>(null);
  const setBoard = reactions?.setBoard;
  const turnsOrNull = turns ?? null;
  useLayoutEffect(() => {
    if (!setBoard) return;
    setBoard({ el: box.current, turns: turnsOrNull });
    return () => setBoard({ el: null, turns: null });
  }, [setBoard, turnsOrNull]);

  const shown = reactions?.on ? reactions.shown : [];
  const art = useStickerArt(shown.some((r) => r.sticker));
  // Where the squares sit in the overlay, measured whenever reactions change (they're short-lived).
  const [squares, setSquares] = useState<Box | null>(null);
  const count = shown.length;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || count === 0) return;
    const outer = el.getBoundingClientRect();
    const inner = squaresBox(el);
    setSquares({
      left: inner.left - outer.left + BLEED_PX,
      top: inner.top - outer.top + BLEED_PX,
      width: inner.width,
      height: inner.height,
    });
  }, [count]);
  return (
    <div ref={box} className="relative size-full">
      {children}
      {reactions?.aiming && <div aria-hidden className="pointer-events-none absolute -inset-1 z-20 rounded-lg ring-4 ring-primary/80" />}
      {shown.length > 0 && (
        <div aria-hidden className="@container pointer-events-none absolute -inset-3 z-20 overflow-hidden">
          {shown.map((r) => (
            <Reaction key={r.id} reaction={r} landing={landingOf(r.place, turnsOrNull, r.spot)} squares={squares} stickers={art} />
          ))}
        </div>
      )}
      {reactions?.aiming && <AimLayer />}
    </div>
  );
}

/** Emote size: a bit under one square, within limits. A sticker is tiny, about two thirds of a square, so it never hides pieces. */
const EMOTE_SIZE = 'clamp(24px, 10cqw, 56px)';
const STICKER_SIZE = 'clamp(24px, 8cqw, 44px)';
/** The overlay reaches this far past the board on each side (`-inset-3`). */
const BLEED_PX = 12;

/** Keeps the middle of something `size` wide at least half of it inside the overlay, so it shows whole. */
const within = (size: string, at: string) => `clamp(calc(${size} / 2), ${at}, calc(100% - ${size} / 2))`;

/** The reaction's middle on a frame spot, or on a point of the squares (`squares`: their box in the overlay). */
function anchorStyle(landing: Landing, size: string, squares: Box | null): CSSProperties {
  if (landing.on === 'board') {
    if (!squares) return { display: 'none' };
    return {
      left: within(size, `${(squares.left + landing.x * squares.width).toFixed(1)}px`),
      top: within(size, `${(squares.top + landing.y * squares.height).toFixed(1)}px`),
    };
  }
  const { edge, along } = landing.spot;
  const near = `calc(${size} / 2)`;
  const far = `calc(100% - ${size} / 2)`;
  const across = within(size, `${(along * 100).toFixed(1)}%`);
  if (edge === 'top' || edge === 'bottom') return { left: across, top: edge === 'top' ? near : far };
  return { left: edge === 'left' ? near : far, top: across };
}

const seconds = (ms: number) => ms / 1000;

function Reaction({
  reaction,
  landing,
  squares,
  stickers,
}: {
  reaction: ShownReaction;
  landing: Landing;
  squares: Box | null;
  stickers: StickerUrls | null;
}) {
  const still = useReducedMotion() ?? false;
  const kind = motionOf(reaction);
  const size = kind === 'sticker' ? STICKER_SIZE : EMOTE_SIZE;
  const art = <ReactionPicture art={reaction} stickers={stickers} className="drop-shadow-[0_3px_4px_rgb(0_0_0/0.4)]" />;
  // The name goes under it, or over it at the bottom of the board.
  const below = landing.on === 'board' ? landing.y < 0.75 : landing.spot.edge !== 'bottom';
  const sender = <Sender reaction={reaction} below={below} edge={landing.on === 'frame' ? landing.spot : null} />;
  return (
    <div className="absolute size-0" style={anchorStyle(landing, size, squares)}>
      <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ width: size, height: size }}>
        {kind === 'sticker' ? (
          <Sticker art={art} sender={sender} still={still} />
        ) : still ? (
          <StillBadge art={art} sender={sender} />
        ) : kind === 'throw' ? (
          <Tomato art={art} sender={sender} />
        ) : (
          <Floater art={art} sender={sender} />
        )}
      </div>
    </div>
  );
}

interface PartsProps {
  art: ReactNode;
  sender: ReactNode;
}

/** Pops up, rises with a little sway, gone in under two seconds. */
function Floater({ art, sender }: PartsProps) {
  const transition: Transition = { duration: seconds(FLOAT_MS), times: [0, 0.15, 0.75, 1], ease: 'easeOut' };
  return (
    <motion.div
      className="relative size-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 0], y: ['0%', '-40%', '-150%', '-210%'], x: ['0%', '8%', '-8%', '0%'] }}
      transition={transition}
    >
      <motion.div className="size-full" initial={{ scale: 0.4 }} animate={{ scale: [0.4, 1.15, 1, 0.9] }} transition={transition}>
        {art}
      </motion.div>
      {sender}
    </motion.div>
  );
}

/** Lobbed in a short arc onto its spot with a spin, squashes into a splat, and the splat fades where it landed. */
function Tomato({ art, sender }: PartsProps) {
  const duration = seconds(THROW_MS);
  // Flight until 30%, squash and splat by 40%; the splat holds, then fades out.
  const flight = [0, 0.1, 0.2, 0.3, 0.36, 0.4];
  const splat = [0, 0.3, 0.36, 0.42, 0.75, 1];
  return (
    <div className="relative size-full">
      <motion.div
        className="absolute -inset-1/4 [background:radial-gradient(circle,#e5372b_0_36%,transparent_38%),radial-gradient(circle_at_18%_28%,#e5372b_0_11%,transparent_12%),radial-gradient(circle_at_84%_22%,#c92a20_0_9%,transparent_10%),radial-gradient(circle_at_78%_80%,#e5372b_0_12%,transparent_13%),radial-gradient(circle_at_22%_78%,#c92a20_0_8%,transparent_9%),radial-gradient(circle_at_50%_6%,#e5372b_0_6%,transparent_7%)]"
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: [0, 0, 1.15, 1, 1, 1], opacity: [0, 0, 0.95, 0.9, 0.85, 0] }}
        transition={{ duration, times: splat }}
      />
      <motion.div
        className="relative size-full"
        initial={{ opacity: 0 }}
        animate={{
          opacity: [1, 1, 1, 1, 1, 0],
          x: ['140%', '95%', '45%', '0%', '0%', '0%'],
          y: ['60%', '-60%', '-55%', '0%', '0%', '0%'],
          rotate: [-240, -150, -60, 0, 0, 0],
          scaleX: [1.3, 1.2, 1.1, 1, 1.45, 1.5],
          scaleY: [1.3, 1.2, 1.1, 1, 0.55, 0.45],
        }}
        transition={{ duration, times: flight, ease: 'linear' }}
      >
        {art}
      </motion.div>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: [0, 0, 1, 1, 0] }} transition={{ duration, times: [0, 0.3, 0.36, 0.8, 1] }}>
        {sender}
      </motion.div>
    </div>
  );
}

/** Slapped on: drops in big and tilted, bounces flat, wobbles once, stays a moment and fades. Reduced motion: just fades. */
function Sticker({ art, sender, still }: PartsProps & { still: boolean }) {
  const duration = seconds(STICKER_MS);
  const times = [0, 0.08, 0.13, 0.18, 0.8, 1];
  return (
    <motion.div
      className="relative size-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 1, 1, 0] }}
      transition={{ duration, times }}
    >
      {still ? (
        art
      ) : (
        <motion.div
          className="size-full"
          initial={{ scale: 1.6, rotate: -14 }}
          animate={{ scale: [1.6, 0.92, 1.04, 1, 1, 0.94], rotate: [-14, 4, -3, -2, -2, -2] }}
          transition={{ duration, times, ease: 'easeOut' }}
        >
          {art}
        </motion.div>
      )}
      {sender}
    </motion.div>
  );
}

/** Reduced motion: nothing flies; a small badge fades in where it lands and fades out. */
function StillBadge({ art, sender }: PartsProps) {
  return (
    <motion.div
      className="relative size-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 0] }}
      transition={{ duration: seconds(FLOAT_MS), times: [0, 0.1, 0.8, 1] }}
    >
      <div className="size-full rounded-full border-2 border-ink bg-ink/70 p-1">{art}</div>
      {sender}
    </motion.div>
  );
}

/** Who sent it, small, with their team's color (spectators without). */
function Sender({ reaction, below, edge }: { reaction: ShownReaction; below: boolean; edge: Spot | null }) {
  const { session, teamTint } = useSeatContext();
  const team = reaction.seatId ? session.seats.find((s) => s.id === reaction.seatId)?.team : undefined;
  const side = edge?.edge;
  return (
    <span
      className={cn(
        'absolute flex max-w-32 items-center gap-1 whitespace-nowrap rounded-md bg-ink/85 px-1 py-px font-bold text-[10px] text-white leading-tight',
        below ? 'top-full mt-0.5' : 'bottom-full mb-0.5',
        side === 'left' ? 'left-0' : side === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2',
      )}
      style={team ? tintStyle(teamTint(team)) : undefined}
    >
      {team && <span className="size-2 shrink-0 rounded-full bg-(--tint)" />}
      <span className="truncate">{reaction.mine ? <Trans>You</Trans> : reaction.name}</span>
    </span>
  );
}
