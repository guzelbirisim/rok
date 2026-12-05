import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { FourArmy, FourOutReason, FourPlayerState, FourVariant } from '@rok/shared';
import { CrownIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { FourPieceArt } from '@/boards/FourPlayerBoard';
import { ARMY_COLORS } from '@/boards/fourPlayerGeometry';
import { cn } from '@/lib/utils';
import { ARMY_NAMES } from './names';

export interface ArmyBadgeProps {
  army: FourArmy;
  player: FourPlayerState;
  variant: FourVariant;
  isTurn: boolean;
  /** Most points right now (FFA). */
  leading: boolean;
  /** Teams: this army's fall ended the game (its pieces stay in color, so the final position still reads). */
  fallen?: FourOutReason;
  /** The live game: who plays this army, so every corner says whose it is. */
  name?: string;
  /** The viewer plays this army. */
  you?: boolean;
  /** The army's clock (live timed games). */
  clock?: ReactNode;
}

/** One or two short words: they sit in a small corner tile. */
const STATUS_TEXT: Record<FourOutReason, MessageDescriptor> = {
  checkmated: msg({ message: 'Mated', context: '4 Player Chess army status' }),
  stalemated: msg({ message: 'Stalemated', context: '4 Player Chess army status' }),
  'king-captured': msg({ message: 'King lost', context: '4 Player Chess army status' }),
  resigned: msg({ message: 'Resigned', context: '4 Player Chess army status' }),
  timeout: msg({ message: 'Flagged', context: '4 Player Chess army status' }),
  abandoned: msg({ message: 'Left', context: '4 Player Chess army status' }),
  claimed: msg({ message: 'Claimed', context: '4 Player Chess army status' }),
  empty: msg({ message: 'Open ground', context: '4 Player Chess army status' }),
};

/** The army's tile in its cut-away corner: king, points with a "+N" pop, turn glow and status. */
export function ArmyBadge({ army, player, variant, isTurn, leading, fallen, name: playerName, you, clock }: ArmyBadgeProps) {
  const { t } = useLingui();
  const out = player.status !== 'active';
  const gained = useGain(player.points);
  const name = t(ARMY_NAMES[army]);
  // A seat nobody took (1v1v1): its corner has no army at all.
  if (player.reason === 'empty')
    return (
      <div className="@container grid size-full place-items-center rounded-[18%] bg-muted/60 text-center text-muted-foreground">
        <span className="sr-only">{name}</span>
        <span className="px-[8%] font-display text-[13cqw] leading-tight font-semibold">{t(STATUS_TEXT.empty)}</span>
      </div>
    );
  const status = fallen ?? (out ? player.reason : null);
  return (
    <div
      style={{ '--army': ARMY_COLORS[army] } as CSSProperties}
      data-turn={isTurn || undefined}
      title={variant === 'ffa' ? t`${name}: ${plural(player.points, { one: '# point', other: '# points' })}` : name}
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
      {playerName !== undefined ? (
        <PlayerLabel
          army={name}
          player={playerName}
          you={!!you}
          // Teams: the army whose fall ended the game has a stopped clock that no longer means anything.
          out={out || !!fallen}
          clock={clock}
          points={variant === 'ffa' ? player.points : null}
        />
      ) : (
        <>
          <span className={status ? 'size-[34%]' : 'size-[44%]'} aria-hidden>
            <FourPieceArt army={army} type="k" live={!out} />
          </span>
          <span className="sr-only">{name}</span>
        </>
      )}
      {playerName !== undefined ? null : variant === 'ffa' ? (
        <span className="font-display text-[26cqw] leading-none font-bold tabular-nums">{player.points}</span>
      ) : (
        !status && <span className="font-display text-[16cqw] leading-tight font-semibold">{name}</span>
      )}
      {status && (
        <span
          className={cn(
            // Two lines rather than cut off: some languages need a longer word ("Süresi bitti").
            'mt-[4%] max-w-[96%] rounded-[0.6em] px-[6%] text-center font-display text-[13cqw] leading-tight font-semibold text-balance',
            fallen ? 'bg-destructive text-white' : 'bg-background/80',
          )}
        >
          {t(STATUS_TEXT[status])}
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

/**
 * Who plays the army, in its corner: "You" or the name, the army's color word, its clock (or points).
 * Sized in container units, so it reads on a phone's small corner and a big screen's.
 */
export function PlayerLabel({
  army,
  player,
  you,
  out,
  clock,
  points,
}: {
  army: string;
  player: string;
  you: boolean;
  out: boolean;
  clock?: ReactNode;
  points: number | null;
}) {
  const { t } = useLingui();
  return (
    // Container units fit the corner, with a floor so a phone's small corner stays readable.
    <span className="flex w-full min-w-0 flex-col items-center gap-[3%] px-[6%] text-center">
      <span
        className={cn(
          'max-w-full shrink-0 truncate rounded-full px-[8%] font-display text-[length:max(9px,14cqw)] leading-tight font-semibold',
          you && 'bg-(--army) text-zinc-900',
        )}
      >
        {you ? t`You` : player}
      </span>
      <span className="max-w-full shrink-0 truncate font-display text-[length:max(8px,11cqw)] leading-tight font-semibold text-(--army) [filter:brightness(1.25)]">
        {army}
      </span>
      {!out && clock}
      {points !== null && <span className="font-display text-[length:max(10px,18cqw)] leading-none font-bold tabular-nums">{points}</span>}
    </span>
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
