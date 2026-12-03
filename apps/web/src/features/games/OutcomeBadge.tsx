import type { GameResult } from '@chessdc/shared';
import { Handshake, Minus, Trophy, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Outcome } from './gameView';

const STYLES: Record<Outcome, { label: string; icon: typeof Trophy; className: string }> = {
  win: {
    label: 'Win',
    icon: Trophy,
    className: 'bg-candy-green text-white shadow-[0_3px_0_color-mix(in_oklab,var(--candy-green)_55%,black)]',
  },
  loss: {
    label: 'Loss',
    icon: X,
    className: 'bg-candy-coral text-white shadow-[0_3px_0_color-mix(in_oklab,var(--candy-coral)_55%,black)]',
  },
  draw: {
    label: 'Draw',
    icon: Handshake,
    className: 'bg-candy-sky text-white shadow-[0_3px_0_color-mix(in_oklab,var(--candy-sky)_55%,black)]',
  },
  none: { label: 'No result', icon: Minus, className: 'bg-surface-3 text-muted-foreground' },
};

/** Chunky win / loss / draw pill. */
export function OutcomeBadge({ outcome, className }: { outcome: Outcome; className?: string }) {
  const { label, icon: Icon, className: tone } = STYLES[outcome];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-display text-sm leading-none font-semibold [text-shadow:0_1px_0_rgb(0_0_0/0.2)]',
        tone,
        className,
      )}
    >
      <Icon className="size-4" strokeWidth={2.6} />
      {label}
    </span>
  );
}

const SCORE_TEXT: Record<NonNullable<GameResult>, string> = { '1-0': '1-0', '0-1': '0-1', '1/2-1/2': '½-½' };

/** Win/loss/draw for the viewer; the plain score for games they watched or imported. */
export function ResultBadge({ outcome, result, className }: { outcome: Outcome; result: GameResult | null; className?: string }) {
  if (outcome !== 'none' || !result) return <OutcomeBadge outcome={outcome} className={className} />;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full bg-surface-3 px-2.5 py-1 font-display text-sm leading-none font-semibold tabular-nums',
        className,
      )}
    >
      {SCORE_TEXT[result]}
    </span>
  );
}
