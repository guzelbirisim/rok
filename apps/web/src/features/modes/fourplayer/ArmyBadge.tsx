import type { FourArmy, FourOutReason, FourPlayerState, FourVariant } from '@rok/shared';
import { CrownIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { FourPieceArt } from '@/boards/FourPlayerBoard';
import { ARMY_COLORS, ARMY_LABELS } from '@/boards/fourPlayerGeometry';
import { cn } from '@/lib/utils';

export interface ArmyBadgeProps {
  army: FourArmy;
  player: FourPlayerState;
  variant: FourVariant;
  isTurn: boolean;
  /** Most points right now (FFA). */
  leading: boolean;
  /** Teams: this army's fall ended the game (its pieces stay in color, so the final position still reads). */
  fallen?: FourOutReason;
}

const STATUS_TEXT: Record<FourOutReason, string> = {
  checkmated: 'Mated',
  stalemated: 'Stalemated',
  'king-captured': 'King lost',
  resigned: 'Resigned',
  timeout: 'Flagged',
  abandoned: 'Left',
  claimed: 'Claimed',
  empty: 'Empty',
};

/** The army's tile in its cut-away corner: king, points with a "+N" pop, turn glow and status. */
export function ArmyBadge({ army, player, variant, isTurn, leading, fallen }: ArmyBadgeProps) {
  const out = player.status !== 'active';
  const gained = useGain(player.points);
  // A seat nobody took (1v1v1): its corner has no army at all.
  if (player.reason === 'empty')
    return (
      <div className="@container grid size-full place-items-center rounded-[18%] border-2 border-dashed border-muted-foreground/40 opacity-70">
        <span className="sr-only">{ARMY_LABELS[army]}</span>
        <span className="rounded-full bg-background/80 px-[8%] font-display text-[13cqw] leading-snug font-semibold whitespace-nowrap">
          {STATUS_TEXT.empty}
        </span>
      </div>
    );
  const status = fallen ?? (out ? player.reason : null);
  return (
    <div
      style={{ '--army': ARMY_COLORS[army] } as CSSProperties}
      data-turn={isTurn || undefined}
      title={`${ARMY_LABELS[army]}${variant === 'ffa' ? `: ${player.points} points` : ''}`}
      className={cn(
        '@container relative flex size-full flex-col items-center justify-center rounded-[18%] border-2 border-(--army)/60 bg-[color-mix(in_oklab,var(--army)_22%,var(--card))] transition-shadow',
        'data-turn:border-(--army) data-turn:shadow-[0_0_0_3px_var(--army),0_0_22px_-2px_var(--army)]',
        out && 'border-dashed opacity-60 grayscale',
        fallen && 'border-destructive shadow-[0_0_0_3px_var(--destructive),0_0_22px_-2px_var(--destructive)]',
        player.inCheck && !out && !fallen && 'animate-wiggle',
      )}
    >
      {leading && variant === 'ffa' && !out && (
        <CrownIcon className="absolute -top-[14%] size-[30%] rotate-[-12deg] fill-candy-yellow text-candy-yellow drop-shadow" aria-hidden />
      )}
      <span className={status ? 'size-[34%]' : 'size-[44%]'} aria-hidden>
        <FourPieceArt army={army} type="k" live={!out} />
      </span>
      <span className="sr-only">{ARMY_LABELS[army]}</span>
      {variant === 'ffa' ? (
        <span className="font-display text-[26cqw] leading-none font-bold tabular-nums">{player.points}</span>
      ) : (
        !status && <span className="font-display text-[16cqw] leading-tight font-semibold">{ARMY_LABELS[army]}</span>
      )}
      {status && (
        <span
          className={cn(
            'mt-[4%] rounded-full px-[6%] font-display text-[13cqw] leading-snug font-semibold whitespace-nowrap',
            fallen ? 'bg-destructive text-white' : 'bg-background/80',
          )}
        >
          {STATUS_TEXT[status]}
        </span>
      )}
      <AnimatePresence>
        {gained && (
          <motion.span
            key={gained.key}
            className="pointer-events-none absolute top-0 rounded-full bg-(--army) px-[8%] font-display text-[18cqw] font-bold text-zinc-900 shadow-pop"
            initial={{ y: '10%', opacity: 0, scale: 0.6 }}
            animate={{ y: '-60%', opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 16 }}
          >
            +{gained.amount}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The latest points gain for a moment after it happens, keyed so each gain pops once. */
function useGain(points: number): { key: number; amount: number } | null {
  const [gain, setGain] = useState<{ key: number; amount: number } | null>(null);
  const previous = useRef(points);
  useEffect(() => {
    const amount = points - previous.current;
    previous.current = points;
    if (amount <= 0) return;
    setGain({ key: points, amount });
    const timer = setTimeout(() => setGain(null), 1600);
    return () => clearTimeout(timer);
  }, [points]);
  return gain;
}
