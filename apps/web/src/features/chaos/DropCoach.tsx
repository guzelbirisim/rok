import { Trans, useLingui } from '@lingui/react/macro';
import type { ArmyId } from '@rok/rules/chaos';
import { HandIcon, XIcon } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { ChaosPieceArt } from '@/boards/ChaosBoardPieces';
import { cn } from '@/lib/utils';

/** Captured enemy piece, now ours, lifted from the pocket onto a glowing square, over and over. */
function DropLoop({ owner }: { owner: ArmyId }) {
  const loop = { duration: 2, repeat: Infinity, repeatDelay: 0.4, times: [0, 0.15, 0.65, 0.8, 1] };
  return (
    <span aria-hidden className="relative block h-14 w-16 shrink-0">
      <motion.span
        className="absolute top-0 right-0 size-7 rounded-[6px] border-2 border-ink"
        style={{ background: '#c5b6ff' }}
        animate={{
          boxShadow: [
            'inset 0 0 0 99px rgb(190 255 60 / 0)',
            'inset 0 0 0 99px rgb(190 255 60 / 0.6)',
            'inset 0 0 0 99px rgb(190 255 60 / 0)',
          ],
        }}
        transition={{ duration: 2.4, repeat: Infinity }}
      />
      <span className="absolute bottom-0 left-0 size-7 rounded-[6px] border-2 border-ink bg-surface-2" />
      <motion.span
        className="absolute bottom-0 left-0 size-7 p-0.5"
        animate={{ x: [0, 0, 36, 36, 0], y: [0, -4, -28, -28, 0], opacity: [1, 1, 1, 0, 0] }}
        transition={loop}
      >
        <ChaosPieceArt kind="n" owner={owner} px={24} />
        <HandIcon className="absolute -right-2 -bottom-2 size-4 fill-white text-ink" strokeWidth={2.4} />
      </motion.span>
    </span>
  );
}

/**
 * One-time coach mark under your pocket the first time a Crazyhouse game hands you a piece. It floats
 * over your seat card (absolutely placed), leaving the board clear and the same size. `above` puts it over
 * the pocket instead, for a pocket at the bottom of a column (beside the board on wide screens).
 */
export function DropCoach({ owner, onDone, above = false }: { owner: ArmyId; onDone: () => void; above?: boolean }) {
  const { t } = useLingui();
  return (
    <MotionConfig reducedMotion="user">
      <div
        role="status"
        className={cn(
          'absolute left-0 z-30 flex items-center gap-3 rounded-[16px] border-3 border-ink bg-star p-2.5 pr-9 text-ink shadow-[0_4px_0_var(--ink)] animate-in fade-in-0 zoom-in-95',
          above ? 'bottom-full mb-3 w-full' : 'top-full mt-2 w-[min(20rem,calc(100vw-2rem))]',
        )}
      >
        <DropLoop owner={owner} />
        <p className="text-sm leading-snug font-extrabold">
          <Trans>Captured pieces join your army. Drag one onto the board.</Trans>
        </p>
        <button
          type="button"
          aria-label={t`Got it`}
          onClick={onDone}
          className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full outline-none hover:bg-ink/10 focus-visible:ring-4 focus-visible:ring-ink/40"
        >
          <XIcon className="size-4" strokeWidth={3} />
        </button>
        <span
          aria-hidden
          className={cn(
            'absolute left-6 size-3.5 rotate-45 border-ink bg-star',
            above ? '-bottom-2 border-r-3 border-b-3' : '-top-2 border-t-3 border-l-3',
          )}
        />
      </div>
    </MotionConfig>
  );
}
