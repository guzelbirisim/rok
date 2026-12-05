import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Handshake, Minus, Trophy, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tip } from '@/ui/tooltip';
import type { Outcome } from './gameView';

const STYLES: Record<Outcome, { label: MessageDescriptor; hint: MessageDescriptor; icon: typeof Trophy; className: string }> = {
  win: {
    label: msg({ message: 'Win', context: 'game result' }),
    hint: msg`You won this game`,
    icon: Trophy,
    className: 'bg-primary text-ink',
  },
  loss: { label: msg`Loss`, hint: msg`You lost this game`, icon: X, className: 'bg-warning text-ink' },
  draw: {
    label: msg({ message: 'Draw', context: 'game result' }),
    hint: msg`A draw: nobody won`,
    icon: Handshake,
    className: 'bg-accent text-ink',
  },
  none: { label: msg`No result`, hint: msg`The game stopped before anyone won`, icon: Minus, className: 'bg-ink text-muted-foreground' },
};

/** Chunky win / loss / draw pill; hovering explains it in words. */
export function OutcomeBadge({ outcome, className }: { outcome: Outcome; className?: string }) {
  const { t } = useLingui();
  const { label, hint, icon: Icon, className: tone } = STYLES[outcome];
  return (
    <Tip label={t(hint)}>
      <span
        className={cn(
          'arcade-label inline-flex items-center gap-1 rounded-[9px] border-2 border-ink px-2 py-1 text-xs leading-none',
          tone,
          className,
        )}
      >
        <Icon className="size-3.5" strokeWidth={2.6} />
        {t(label)}
      </span>
    </Tip>
  );
}
