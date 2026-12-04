import { Handshake, Minus, Trophy, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tip } from '@/ui/tooltip';
import type { Outcome } from './gameView';

const STYLES: Record<Outcome, { label: string; hint: string; icon: typeof Trophy; className: string }> = {
  win: { label: 'Win', hint: 'You won this game', icon: Trophy, className: 'bg-primary text-ink' },
  loss: { label: 'Loss', hint: 'You lost this game', icon: X, className: 'bg-warning text-ink' },
  draw: { label: 'Draw', hint: 'A draw: nobody won', icon: Handshake, className: 'bg-accent text-ink' },
  none: { label: 'No result', hint: 'The game stopped before anyone won', icon: Minus, className: 'bg-ink text-muted-foreground' },
};

/** Chunky win / loss / draw pill; hovering explains it in words. */
export function OutcomeBadge({ outcome, className }: { outcome: Outcome; className?: string }) {
  const { label, hint, icon: Icon, className: tone } = STYLES[outcome];
  return (
    <Tip label={hint}>
      <span
        className={cn(
          'arcade-label inline-flex items-center gap-1 rounded-[9px] border-2 border-ink px-2 py-1 text-xs leading-none',
          tone,
          className,
        )}
      >
        <Icon className="size-3.5" strokeWidth={2.6} />
        {label}
      </span>
    </Tip>
  );
}
