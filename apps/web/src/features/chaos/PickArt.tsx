import type { ArmyId, GuestKind } from '@rok/rules/chaos';
import { CrownIcon, DicesIcon, SlidersHorizontalIcon } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { ChaosPieceArt, GuestPieceArt } from '@/boards/ChaosBoardPieces';
import type { ChaosPick } from './presets';

const GUESTS: readonly GuestKind[] = ['a', 'c', 'w', 'm'];
const FFA_KINGS: readonly { army: ArmyId; x: string; y: string }[] = [
  { army: 'red', x: '50%', y: '84%' },
  { army: 'blue', x: '16%', y: '50%' },
  { army: 'yellow', x: '50%', y: '16%' },
  { army: 'green', x: '84%', y: '50%' },
];
const forever = (duration: number, extra?: object) => ({ duration, repeat: Infinity, ease: 'easeInOut', ...extra }) as const;

/** The guests take turns popping up. Holds still on the Amazon with reduced motion. */
function GuestParade() {
  const still = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => setI((n) => (n + 1) % GUESTS.length), 1400);
    return () => clearInterval(timer);
  }, [still]);
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={GUESTS[i]}
        className="absolute inset-0"
        initial={{ scale: 0, rotate: -20 }}
        animate={{ scale: 1, rotate: 0 }}
        exit={{ scale: 0, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 18 }}
      >
        <GuestPieceArt kind={GUESTS[i]!} owner="white" />
      </motion.span>
    </AnimatePresence>
  );
}

/**
 * A tiny looping picture for each lobby tile, so a tile reads without words. With reduced motion the
 * lobby's MotionConfig stills the moves, but opacity loops would keep blinking and pieces that pop up
 * from nothing would stay hidden, so those hold still here.
 */
export function PickArt({ pick }: { pick: ChaosPick }) {
  const still = useReducedMotion() ?? false;
  return (
    <span aria-hidden className="relative block size-12 shrink-0">
      {pick === 'surprise' && (
        <motion.span
          className="absolute inset-0.5 text-star"
          animate={{ rotate: [0, -20, 16, 0], y: [0, -5, 0, 0] }}
          transition={forever(1.1, { repeatDelay: 1.2 })}
        >
          <DicesIcon className="drop-shadow-[0_3px_0_var(--ink)]" strokeWidth={2.2} />
        </motion.span>
      )}
      {pick === 'guests' && <GuestParade />}
      {pick === 'fog' && (
        <>
          <motion.span className="absolute inset-1" animate={still ? undefined : { opacity: [1, 0.15, 1] }} transition={forever(2.6)}>
            <ChaosPieceArt kind="n" owner="white" px={40} />
          </motion.span>
          <motion.span
            className="absolute top-3 left-0 h-4 w-9 rounded-full bg-[#c9bff0]/85 blur-[1.5px]"
            animate={{ x: [-4, 14, -4] }}
            transition={forever(2.6)}
          />
          <motion.span
            className="absolute bottom-2 left-3 h-3.5 w-8 rounded-full bg-[#c9bff0]/70 blur-[1.5px]"
            animate={{ x: [8, -6, 8] }}
            transition={forever(2.6)}
          />
        </>
      )}
      {pick === 'atomic' && (
        <>
          {!still && (
            <motion.span
              className="absolute inset-0 rounded-full border-4 border-warning"
              animate={{ scale: [0.3, 1.25], opacity: [0.95, 0] }}
              transition={{ duration: 1.1, repeat: Infinity, repeatDelay: 0.7, ease: 'easeOut' }}
            />
          )}
          <motion.span
            className="absolute inset-1.5"
            animate={still ? undefined : { scale: [1, 1, 0.6, 1], opacity: [1, 1, 0, 1] }}
            transition={{ duration: 1.8, repeat: Infinity, times: [0, 0.05, 0.3, 1] }}
          >
            <ChaosPieceArt kind="q" owner="black" px={36} />
          </motion.span>
        </>
      )}
      {pick === 'crazyhouse' && (
        <>
          <span className="absolute inset-x-1.5 bottom-0 h-3.5 rounded-[5px] border-2 border-ink bg-[#c5b6ff]" />
          <motion.span
            className="absolute inset-x-2 top-0 bottom-1.5"
            animate={still ? undefined : { y: [-14, 0, -3, 0, 0], opacity: [0, 1, 1, 1, 0] }}
            transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 0.3, times: [0, 0.35, 0.5, 0.65, 1] }}
          >
            <ChaosPieceArt kind="n" owner="white" px={32} />
          </motion.span>
        </>
      )}
      {pick === 'draft' &&
        (['p', 'n', 'q'] as const).map((kind, i) => (
          <motion.span
            key={kind}
            className="absolute bottom-1 size-6"
            style={{ left: `${i * 32 - 4}%` }}
            animate={still ? undefined : { scale: [0, 1.15, 1, 1, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.25, times: [0, 0.15, 0.25, 0.85, 1] }}
          >
            <ChaosPieceArt kind={kind} owner="white" px={24} />
          </motion.span>
        ))}
      {pick === 'ffa' && (
        <motion.span className="absolute inset-0" animate={{ rotate: 360 }} transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}>
          {FFA_KINGS.map(({ army, x, y }) => (
            <span key={army} className="absolute size-5.5 -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y }}>
              <ChaosPieceArt kind="k" owner={army} px={22} />
            </span>
          ))}
        </motion.span>
      )}
      {pick === 'stays' && (
        <>
          <span className="absolute inset-x-2 top-3 bottom-0">
            <ChaosPieceArt kind="k" owner="white" px={32} />
          </span>
          <motion.span className="absolute -top-1 left-1/2 -ml-2.5 size-5 text-star" animate={{ y: [0, -4, 0] }} transition={forever(1.4)}>
            <CrownIcon className="fill-star drop-shadow-[0_2px_0_var(--ink)]" strokeWidth={2.4} />
          </motion.span>
        </>
      )}
      {pick === 'custom' && (
        <span className="absolute inset-1 text-accent">
          <SlidersHorizontalIcon className="drop-shadow-[0_3px_0_var(--ink)]" strokeWidth={2.4} />
        </span>
      )}
    </span>
  );
}
