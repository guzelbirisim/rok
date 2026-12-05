import { Trans } from '@lingui/react/macro';
import { motion, type Transition, useReducedMotion } from 'motion/react';
import type { CSSProperties, ReactNode } from 'react';
import { illustrations } from '@/assets/illustrations';
import { cn } from '@/lib/utils';
import { tintStyle } from '@/ui/kit/tints';
import { useSeatContext } from '../session/Seat';
import { EMOTES } from './emotes';
import { isThrow, type Spot } from './placement';
import { FLOAT_MS, type ShownReaction, THROW_MS, useReactions } from './ReactionsProvider';

/**
 * The board with reactions playing on its frame. Always wraps the board (switching reactions off
 * must not remount it). The overlay ignores the pointer and reaches 12px past the board, so an emote
 * sits on the frame and only its edge touches the outer squares; it stays inside the page's padding,
 * so nothing scrolls sideways.
 */
export function ReactionBoard({ children }: { children: ReactNode }) {
  const reactions = useReactions();
  const shown = reactions?.on ? reactions.shown : [];
  return (
    <div className="relative size-full">
      {children}
      {shown.length > 0 && (
        <div aria-hidden className="@container pointer-events-none absolute -inset-3 z-20 overflow-hidden">
          {shown.map((r) => (
            <Reaction key={r.id} reaction={r} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Emote size: a bit under one square, within limits. */
const SIZE = 'clamp(24px, 10cqw, 56px)';
const HALF = `(${SIZE} / 2)`;

/** The emote's middle on `spot`, touching the overlay's edge so it shows whole. */
function anchorStyle({ edge, along }: Spot): CSSProperties {
  const near = `calc${HALF}`;
  const far = `calc(100% - ${HALF})`;
  const across = `clamp(${near}, ${(along * 100).toFixed(1)}%, ${far})`;
  if (edge === 'top' || edge === 'bottom') return { left: across, top: edge === 'top' ? near : far };
  return { left: edge === 'left' ? near : far, top: across };
}

const seconds = (ms: number) => ms / 1000;

function Reaction({ reaction }: { reaction: ShownReaction }) {
  const still = useReducedMotion() ?? false;
  const art = (
    <img
      src={illustrations[EMOTES[reaction.emote].art]}
      alt=""
      draggable={false}
      className="size-full select-none object-contain drop-shadow-[0_3px_4px_rgb(0_0_0/0.4)]"
    />
  );
  const sender = <Sender reaction={reaction} />;
  return (
    <div className="absolute size-0" style={anchorStyle(reaction.spot)}>
      <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ width: SIZE, height: SIZE }}>
        {still ? (
          <StillBadge art={art} sender={sender} />
        ) : isThrow(reaction.emote) ? (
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

/** Pops up, rises along the edge with a little sway, gone in under two seconds. */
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

/** Thrown at the screen: comes in big and spinning, splats on the board's edge, then slides off. */
function Tomato({ art, sender }: PartsProps) {
  const duration = seconds(THROW_MS);
  // Flight until 20%, splat by 26%, then it sticks until halfway and slides off.
  const times = [0, 0.2, 0.26, 1];
  return (
    <motion.div
      className="relative size-full"
      animate={{ y: ['0%', '0%', '120%'], opacity: [1, 1, 0] }}
      transition={{ duration, times: [0, 0.5, 1], ease: 'easeIn' }}
    >
      <motion.div
        className="absolute -inset-1/4 [background:radial-gradient(circle,#e5372b_0_36%,transparent_38%),radial-gradient(circle_at_18%_28%,#e5372b_0_11%,transparent_12%),radial-gradient(circle_at_84%_22%,#c92a20_0_9%,transparent_10%),radial-gradient(circle_at_78%_80%,#e5372b_0_12%,transparent_13%),radial-gradient(circle_at_22%_78%,#c92a20_0_8%,transparent_9%),radial-gradient(circle_at_50%_6%,#e5372b_0_6%,transparent_7%)]"
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: [0, 0, 1.1, 1], opacity: [0, 0, 0.95, 0.85] }}
        transition={{ duration, times }}
      />
      <motion.div
        className="relative size-full"
        initial={{ opacity: 0 }}
        animate={{
          opacity: [0, 1, 1, 1],
          scaleX: [2.6, 1, 1.35, 1.2],
          scaleY: [2.6, 1, 0.7, 0.8],
          rotate: [-160, 0, 0, 0],
          y: ['70%', '0%', '0%', '0%'],
        }}
        transition={{ duration, times, ease: 'easeOut' }}
      >
        {art}
      </motion.div>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: [0, 0, 1, 1] }} transition={{ duration, times }}>
        {sender}
      </motion.div>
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
function Sender({ reaction }: { reaction: ShownReaction }) {
  const { session, teamTint } = useSeatContext();
  const team = reaction.seatId ? session.seats.find((s) => s.id === reaction.seatId)?.team : undefined;
  const { edge } = reaction.spot;
  const name = reaction.name;
  return (
    <span
      className={cn(
        'absolute flex max-w-32 items-center gap-1 whitespace-nowrap rounded-md bg-ink/85 px-1 py-px font-bold text-[10px] text-white leading-tight',
        edge === 'bottom' ? 'bottom-full mb-0.5' : 'top-full mt-0.5',
        edge === 'left' ? 'left-0' : edge === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2',
      )}
      style={team ? tintStyle(teamTint(team)) : undefined}
    >
      {team && <span className="size-2 shrink-0 rounded-full bg-(--tint)" />}
      <span className="truncate">{reaction.mine ? <Trans>You</Trans> : name}</span>
    </span>
  );
}
