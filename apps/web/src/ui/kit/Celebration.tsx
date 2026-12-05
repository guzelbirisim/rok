import { useLingui } from '@lingui/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useEffect } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { burstConfetti } from '@/lib/confetti';
import { type Label, labelText, renderText, type Text } from '@/lib/i18n/text';
import { playSound } from '@/lib/sound';
import { Illustration } from './Illustration';

export interface CelebrationProps {
  /** Shows the overlay and fires confetti each time it turns true. */
  show: boolean;
  title: Label;
  subtitle?: Text;
  illustration?: IllustrationName;
  /** Buttons under the text, e.g. "Rematch". */
  actions?: ReactNode;
  /** Play the win jingle when shown. */
  sound?: boolean;
  onDismiss?: () => void;
}

/**
 * The victory burst without the overlay: confetti (none with reduced motion) and the win jingle each
 * time `show` turns true. Game screens use it with their result panel so the final board stays in view.
 */
export function useCelebration(show: boolean, sound = true): void {
  useEffect(() => {
    if (!show) return;
    burstConfetti();
    if (sound) playSound('win');
  }, [show, sound]);
}

/**
 * Victory moment over the whole screen: confetti, a bouncing trophy and a big title. Calm when reduced
 * motion is on. It covers what is under it, so game screens use `useCelebration` with an in-place panel instead.
 */
export function Celebration({ show, title, subtitle, illustration = 'trophy', actions, sound = true, onDismiss }: CelebrationProps) {
  const { i18n } = useLingui();
  const heading = labelText(i18n, title);
  const reduced = useReducedMotion();
  useCelebration(show, sound);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          role="dialog"
          aria-label={heading}
          className="fixed inset-0 z-40 grid place-items-center bg-ink/70 p-4 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onDismiss?.();
          }}
        >
          <motion.div
            className="flex w-full max-w-sm flex-col items-center gap-2 arcade-panel bg-popover p-6 text-center"
            initial={reduced ? { opacity: 0 } : { scale: 0.6, y: 40, opacity: 0 }}
            animate={reduced ? { opacity: 1 } : { scale: 1, y: 0, opacity: 1 }}
            exit={{ opacity: 0, scale: reduced ? 1 : 0.9 }}
            transition={{ type: 'spring', stiffness: 380, damping: 18 }}
          >
            <motion.div
              initial={reduced ? false : { rotate: -25, scale: 0.4 }}
              animate={reduced ? undefined : { rotate: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 9, delay: 0.1 }}
            >
              <Illustration name={illustration} className="size-28" />
            </motion.div>
            <h2 className="arcade-title animate-title-slam text-4xl text-primary [text-shadow:3px_3px_0_var(--ink),6px_6px_0_var(--pink)]">
              {heading}
            </h2>
            {subtitle && <p className="text-muted-foreground">{renderText(i18n, subtitle)}</p>}
            {actions && <div className="mt-3 flex w-full flex-col gap-3">{actions}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
