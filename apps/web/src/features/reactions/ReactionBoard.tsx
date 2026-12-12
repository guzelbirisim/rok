import { Trans } from '@lingui/react/macro';
import { motion, type Transition, useReducedMotion } from 'motion/react';
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { tintStyle } from '@/ui/kit/tints';
import { useSeatContext } from '../session/Seat';
import { AimLayer } from './AimLayer';
import { type Box, squaresBox } from './boardBox';
import { isCharacter } from './emotes';
import { type BoardTurns, type Landing, landingOf, motionOf, nameSide } from './placement';
import { ReactionPicture } from './ReactionPicture';
import { FLOAT_MS, type ShownReaction, STICKER_MS, THROW_MS, useReactions } from './ReactionsProvider';
import { type StickerArt, useStickerArt } from './useStickerArt';

/**
 * The board with reactions playing on it and on its frame. Always wraps the board (switching reactions off
 * must not remount it). `turns` is how the board is drawn on this screen; without it reactions stay on the
 * frame. The overlay ignores the pointer and reaches 12px past the board, so a reaction on the frame only
 * touches the outer squares; it stays inside the page's padding, so nothing scrolls sideways. The overlay
 * clips, so each reaction keeps far enough inside it to show whole (a splat or a slap sits on the outer squares).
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
        <div aria-hidden data-reactions className="@container pointer-events-none absolute -inset-3 z-20 overflow-hidden">
          {shown.map((r) => (
            <Reaction key={r.id} reaction={r} landing={landingOf(r.place, turnsOrNull, r.spot)} squares={squares} stickers={art} />
          ))}
        </div>
      )}
      {reactions?.aiming && <AimLayer />}
    </div>
  );
}

/**
 * Emote size: a bit under one square, within limits. Animated characters a touch bigger, so their faces read. A
 * sticker picture stays small, about two thirds of a square, so it never hides pieces.
 */
const EMOTE_SIZE = 'clamp(24px, 10cqw, 56px)';
const CHARACTER_SIZE = 'clamp(26px, 11cqw, 62px)';
const STICKER_SIZE = 'clamp(26px, 9cqw, 48px)';
/** The overlay reaches this far past the board on each side (`-inset-3`). */
const BLEED_PX = 12;
/** How far each kind reaches from its middle, in its sizes: a tomato's splat and flying drops, a sticker slapped on big. */
const REACH = { throw: 1.15, sticker: 0.8, float: 0.5 } as const;

/** Keeps a middle at least `reach` inside the overlay's edges, so everything around it shows whole. */
const within = (reach: string, at: string) => `clamp(${reach}, ${at}, calc(100% - ${reach}))`;

/** The reaction's middle on a frame spot, or on a point of the squares (`squares`: their box in the overlay). */
function anchorStyle(landing: Landing, reach: string, squares: Box | null): CSSProperties {
  if (landing.on === 'board') {
    if (!squares) return { display: 'none' };
    return {
      left: within(reach, `${(squares.left + landing.x * squares.width).toFixed(1)}px`),
      top: within(reach, `${(squares.top + landing.y * squares.height).toFixed(1)}px`),
    };
  }
  const { edge, along } = landing.spot;
  const far = `calc(100% - ${reach})`;
  const across = within(reach, `${(along * 100).toFixed(1)}%`);
  if (edge === 'top' || edge === 'bottom') return { left: across, top: edge === 'top' ? reach : far };
  return { left: edge === 'left' ? reach : far, top: across };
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
  stickers: StickerArt | null;
}) {
  const still = useReducedMotion() ?? false;
  const kind = motionOf(reaction);
  const size = reaction.sticker ? (isCharacter(reaction.sticker) ? CHARACTER_SIZE : STICKER_SIZE) : EMOTE_SIZE;
  const reach = `calc(${size} * ${REACH[kind]})`;
  const art = <ReactionPicture art={reaction} stickers={stickers} className="drop-shadow-[0_3px_4px_rgb(0_0_0/0.4)]" />;
  // The name goes under it, or over it at the bottom of the board.
  const below = landing.on === 'board' ? landing.y < 0.75 : landing.spot.edge !== 'bottom';
  const sender = <Sender reaction={reaction} below={below} side={nameSide(landing)} />;
  return (
    <div className="absolute size-0" style={anchorStyle(landing, reach, squares)}>
      <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ width: size, height: size }}>
        {kind === 'sticker' ? (
          <Sticker art={art} sender={sender} still={still} />
        ) : kind === 'throw' ? (
          <Tomato art={art} sender={sender} below={below} still={still} />
        ) : still ? (
          <StillBadge art={art} sender={sender} />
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

/** How far a floater rises, in its sizes, where there's room above it. */
const RISE = 2.1;

/** Pops up, rises with a little sway, gone in under two seconds. Near the top it rises only as far as there's room. */
function Floater({ art, sender }: PartsProps) {
  const root = useRef<HTMLDivElement>(null);
  const [rise, setRise] = useState<number | null>(null);
  // Measured once it shows (a spot on the squares waits for their box): the room above it, in its sizes.
  useLayoutEffect(() => {
    const el = root.current;
    if (rise !== null || !el) return;
    const overlay = el.closest('[data-reactions]');
    const r = el.getBoundingClientRect();
    if (!overlay || r.height === 0) return;
    setRise(Math.min(RISE, (r.top - overlay.getBoundingClientRect().top) / r.height));
  });
  if (rise === null) return <div ref={root} className="relative size-full" />;
  const transition: Transition = { duration: seconds(FLOAT_MS), times: [0, 0.15, 0.75, 1], ease: 'easeOut' };
  // One named ease on the fade would bend its whole timeline (it fades out early), and easing each step of the
  // rise would stall it between steps: both run linear between their keyframes.
  const steady: Transition = { ...transition, ease: 'linear' };
  const y = [0, 40, 150, 210].map((n) => `${((-n * rise) / RISE).toFixed(1)}%`);
  return (
    <motion.div
      ref={root}
      className="relative size-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 0], y, x: ['0%', '8%', '-8%', '0%'] }}
      transition={{ ...transition, opacity: steady, y: steady }}
    >
      <motion.div className="size-full" initial={{ scale: 0.4 }} animate={{ scale: [0.4, 1.15, 1, 0.9] }} transition={transition}>
        {art}
      </motion.div>
      {sender}
    </motion.div>
  );
}

/** Share of the throw spent in the air; it squashes and splats right after. */
const LAND = 0.3;
const LOB_STEPS = 12;

/** A lob's keyframes, sharing `times`; positions in px. */
interface Lob {
  times: number[];
  ball: { x: number[]; y: number[]; rotate: number[]; scaleX: number[]; scaleY: number[]; opacity: number[] };
  shadow: { x: number[]; y: number[]; scale: number[]; opacity: number[] };
  /** The tomato's width. */
  size: number;
}

/** The lob of a tomato `size` wide whose middle is `toBottom` above the overlay's bottom edge. */
function lob(size: number, toBottom: number): Lob {
  // From just under the overlay (the thrower's side of the screen), a bit to the right, arcing over its shadow.
  const dx = 1.2 * size;
  const dy = toBottom + size;
  const height = Math.min(2.4 * size, 0.45 * dy + size);
  const times: number[] = [];
  const ball: Lob['ball'] = { x: [], y: [], rotate: [], scaleX: [], scaleY: [], opacity: [] };
  const shadow: Lob['shadow'] = { x: [], y: [], scale: [], opacity: [] };
  for (let i = 0; i <= LOB_STEPS; i++) {
    const k = i / LOB_STEPS;
    const done = 1 - (1 - k) * (1 - k) * 0.35 - 0.65 * (1 - k); // eases out along the ground
    const gx = dx * (1 - done);
    const gy = dy * (1 - done);
    const near = 1 + 0.7 * (1 - k); // bigger while it's closer to you
    times.push(LAND * k);
    ball.x.push(gx);
    ball.y.push(gy - 4 * height * k * (1 - k));
    ball.rotate.push(-480 * (1 - k));
    ball.scaleX.push(near);
    ball.scaleY.push(near);
    ball.opacity.push(1);
    shadow.x.push(gx);
    shadow.y.push(gy);
    shadow.scale.push(0.5 + 0.5 * k);
    shadow.opacity.push(0.3 + 0.7 * k);
  }
  // Squashes flat on the spot and is gone into the splat.
  times.push(LAND + 0.03, LAND + 0.06, 1);
  ball.x.push(0, 0, 0);
  ball.y.push(0.04 * size, 0.06 * size, 0.06 * size);
  ball.rotate.push(0, 0, 0);
  ball.scaleX.push(1.45, 1.6, 1.6);
  ball.scaleY.push(0.6, 0.4, 0.4);
  ball.opacity.push(1, 0, 0);
  shadow.x.push(0, 0, 0);
  shadow.y.push(0, 0, 0);
  shadow.scale.push(1, 1, 1);
  shadow.opacity.push(0, 0, 0);
  return { times, ball, shadow, size };
}

/** Juice running down from the splat: left, top and length in % of the tomato's box. */
const DRIPS = [
  [17.4, 63.2, 57.2],
  [48.2, 67.6, 74.8],
  [72.4, 58.8, 48.4],
] as const;
/** Drops flying off on impact, as directions in tomato sizes. */
const DROPS = [
  [-1.05, -0.8],
  [1.1, -0.65],
  [0.95, 0.9],
  [-0.9, 0.85],
] as const;

/**
 * Lobbed from the bottom of the screen in a high arc with a spin, its shadow sliding in under it; it squashes on
 * the spot and bursts into a juicy splat with seeds and flying drops, the juice drips down, and it all fades.
 * Reduced motion: the tomato shows on its spot and fades into the splat; nothing moves or grows.
 */
function Tomato({ art, sender, below, still }: PartsProps & { below: boolean; still: boolean }) {
  const duration = seconds(THROW_MS);
  const root = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState<Lob | null>(null);
  // Measured once it shows (a spot on the squares waits for their box): its size and how far the overlay's bottom is.
  useLayoutEffect(() => {
    const el = root.current;
    if (still || path || !el) return;
    const overlay = el.closest('[data-reactions]');
    const r = el.getBoundingClientRect();
    if (!overlay || r.width === 0) return;
    setPath(lob(r.width, overlay.getBoundingClientRect().bottom - (r.top + r.height / 2)));
  });
  if (!still && !path) return <div ref={root} className="relative size-full" />;
  // Linear between keyframes, so the times hold (a single named ease bends the whole timeline instead).
  const fades = (times: number[]) => ({ duration, times, ease: 'linear' as const });
  return (
    <div ref={root} className="relative size-full">
      {path && (
        <motion.div
          // Near-black and soft, so it still reads on Neon night's dark squares.
          className="absolute inset-x-[10%] top-[78%] h-[26%] rounded-[50%] bg-black/75 blur-[2px]"
          initial={{ opacity: 0 }}
          animate={path.shadow}
          transition={{ duration, times: path.times, ease: 'linear' }}
        />
      )}
      <motion.div
        className="absolute inset-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0, 1, 1, 0] }}
        transition={fades(still ? [0, 0.26, 0.34, 0.8, 1] : [0, 0.34, 0.36, 0.8, 1])}
      >
        {DRIPS.map(([left, top, height], i) => (
          <motion.div
            key={left}
            className="absolute w-[12.3%] origin-top rounded-full border-[1.5px] border-ink bg-[#d42f24]"
            style={{ left: `${left}%`, top: `${top}%`, height: `${height}%` }}
            initial={{ scaleY: still ? 1 : 0 }}
            animate={still ? undefined : { scaleY: [0, 0, 1, 1] }}
            transition={{ duration, times: [0, 0.38 + i * 0.03, 0.66 + i * 0.04, 1], ease: ['linear', 'easeOut', 'linear'] }}
          />
        ))}
      </motion.div>
      <motion.div
        className="absolute -inset-[60%]"
        initial={{ opacity: 0, scale: still ? 1 : 0.3 }}
        animate={still ? { opacity: [0, 0, 1, 1, 0] } : { opacity: [0, 0, 1, 1, 1, 1, 0], scale: [0.3, 0.3, 1.18, 0.96, 1, 1, 1] }}
        transition={fades(still ? [0, 0.26, 0.34, 0.8, 1] : [0, 0.31, 0.37, 0.42, 0.46, 0.8, 1])}
      >
        <Splat />
      </motion.div>
      {path &&
        DROPS.map(([ux, uy]) => (
          <motion.div
            key={`${ux},${uy}`}
            className="absolute top-[38%] left-[38%] size-[24%] rounded-full border-[1.5px] border-ink bg-[#e5372b]"
            initial={{ opacity: 0 }}
            animate={{
              opacity: [0, 0, 1, 1, 0, 0],
              x: [0, 0, 0.55 * ux, 0.95 * ux, ux, ux].map((n) => n * path.size),
              y: [0, 0, 0.55 * uy - 0.25, 0.95 * uy, uy, uy].map((n) => n * path.size),
              scale: [1, 1, 1.1, 0.8, 0.7, 0.7],
            }}
            transition={{ duration, times: [0, 0.32, 0.38, 0.46, 0.52, 1], ease: ['linear', 'easeOut', 'easeOut', 'easeOut', 'linear'] }}
          />
        ))}
      <motion.div
        className="relative size-full"
        initial={{ opacity: 0 }}
        animate={path ? path.ball : { opacity: [0, 1, 1, 0, 0] }}
        transition={path ? { duration, times: path.times, ease: 'linear' } : fades([0, 0.08, 0.26, 0.34, 1])}
      >
        {art}
      </motion.div>
      {/* The splat and its drips reach well past the tomato, so the name sits clear of them. */}
      <motion.div
        className="absolute inset-0"
        style={{ y: below ? '62%' : '-50%' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0, 1, 1, 0] }}
        transition={fades(still ? [0, 0.02, 0.1, 0.85, 1] : [0, 0.33, 0.38, 0.85, 1])}
      >
        {sender}
      </motion.div>
    </div>
  );
}

/** The splat, drawn on 100 units around its middle in the art's ink. */
function Splat() {
  return (
    <svg viewBox="0 0 100 100" className="size-full overflow-visible text-ink" aria-hidden>
      <path
        fill="#e5372b"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        d="M50 22 C57 18 62 28 67 26 C76 23 80 34 74 40 C81 45 82 55 74 58 C76 66 67 72 60 67 C57 75 45 76 42 68 C34 73 25 67 28 59 C18 58 17 47 25 44 C18 37 25 26 34 30 C35 21 44 18 50 22 Z"
      />
      <path fill="#ff6a5a" opacity=".8" d="M40 37 C46 31 56 33 58 41 C60 49 50 55 44 51 C37 48 36 41 40 37 Z" />
      <ellipse cx="47" cy="46" rx="1.8" ry="2.8" fill="#ffe14d" />
      <ellipse cx="55" cy="51" rx="1.8" ry="2.8" fill="#ffe14d" transform="rotate(30 55 51)" />
      <ellipse cx="42" cy="56" rx="1.8" ry="2.8" fill="#ffe14d" transform="rotate(-25 42 56)" />
      <g fill="#e5372b" stroke="currentColor" strokeWidth="2">
        <circle cx="18" cy="28" r="3.5" />
        <circle cx="84" cy="30" r="2.8" />
        <circle cx="86" cy="70" r="3.2" />
        <circle cx="20" cy="72" r="2.4" />
      </g>
    </svg>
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
      transition={{ duration, times, ease: 'linear' }}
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
      transition={{ duration: seconds(FLOAT_MS), times: [0, 0.1, 0.8, 1], ease: 'linear' }}
    >
      <div className="size-full rounded-full border-2 border-ink bg-ink/70 p-1">{art}</div>
      {sender}
    </motion.div>
  );
}

/** Who sent it, small, with their team's color (spectators without). */
function Sender({ reaction, below, side }: { reaction: ShownReaction; below: boolean; side: 'left' | 'right' | null }) {
  const { session, teamTint } = useSeatContext();
  const team = reaction.seatId ? session.seats.find((s) => s.id === reaction.seatId)?.team : undefined;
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
