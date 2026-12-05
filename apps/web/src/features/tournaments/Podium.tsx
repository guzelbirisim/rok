import { useLingui } from '@lingui/react/macro';
import type { StandingRow } from '@rok/shared';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { Illustration } from '@/ui/kit/Illustration';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { pointsLabel } from './format';

const STEPS = [
  { place: 2, height: 'h-16', color: 'bg-zinc-300', delay: 0.15 },
  { place: 1, height: 'h-24', color: 'bg-candy-yellow', delay: 0.35 },
  { place: 3, height: 'h-12', color: 'bg-candy-orange', delay: 0 },
];

/** Top three on their steps, the winner in the middle with a crown. */
export function Podium({ rows }: { rows: StandingRow[] }) {
  const { t } = useLingui();
  const reduced = useReducedMotion();
  return (
    <div className="flex items-end justify-center gap-2 pt-4 sm:gap-4">
      {STEPS.map((step) => {
        const row = rows[step.place - 1];
        if (!row) return <div key={step.place} className="w-24" />;
        return (
          <motion.div
            key={step.place}
            initial={reduced ? false : { y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18, delay: step.delay }}
            className="flex w-24 flex-col items-center gap-1 sm:w-28"
          >
            <span className="relative">
              {step.place === 1 && <Illustration name="crown" className="absolute -top-7 left-1/2 size-9 -translate-x-1/2 -rotate-6" />}
              <UserAvatar user={row.user} size={step.place === 1 ? 'xl' : 'lg'} />
            </span>
            <span className="w-full truncate text-center font-display font-semibold">{row.user.name}</span>
            <span className="font-display text-sm font-semibold text-muted-foreground tabular-nums">{t(pointsLabel(row.points))}</span>
            <span
              className={cn(
                'grid w-full place-items-start justify-center rounded-t-2xl pt-1 font-display text-3xl font-bold text-zinc-900/80 shadow-soft',
                step.height,
                step.color,
              )}
            >
              {step.place}
            </span>
          </motion.div>
        );
      })}
    </div>
  );
}
