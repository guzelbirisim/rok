import type { Classification, Side } from '@rok/rules';
import type { GameRecord } from '@rok/shared';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, CircleHelp, Repeat2, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { squareXY } from '@/boards/boardMarks';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip, HelpSheet, InfoHint, Meter, Term } from '@/ui/kit';
import type { HelpStep } from '@/ui/kit/HelpSheet';
import { Tip } from '@/ui/tooltip';
import { CLASSIFICATION, SUMMARY_ORDER } from './labels';
import type { GameAnalysis } from './useGameAnalysis';

/** Round badge for a move quality: its color, an ink outline and its icon. */
export function ClassBadge({ classification, size = 'md' }: { classification: Classification; size?: 'xs' | 'sm' | 'md' }) {
  const style = CLASSIFICATION[classification];
  const box = {
    xs: 'size-6 border-2 [&_svg]:size-3.5',
    sm: 'size-8 border-[3px] [&_svg]:size-4',
    md: 'size-11 border-[3px] [&_svg]:size-6',
  }[size];
  return (
    <span
      role="img"
      aria-label={style.label}
      className={cn('grid shrink-0 place-items-center rounded-full border-ink text-ink', box)}
      style={{ backgroundColor: style.color }}
    >
      <style.Icon strokeWidth={2.75} />
    </span>
  );
}

/** Accuracy as a chunky ring with the number in Bungee. */
export function AccuracyRing({ value, color, size = 'lg' }: { value: number | null; color: string; size?: 'sm' | 'lg' }) {
  const deg = (value ?? 0) * 3.6;
  return (
    <span
      role="img"
      aria-label={value === null ? 'Accuracy not ready yet' : `Accuracy ${Math.round(value)}`}
      className={cn(
        'grid shrink-0 place-items-center rounded-full border-[3px] border-ink',
        size === 'lg' ? 'size-32 p-3 sm:size-36' : 'size-14 p-1.5',
      )}
      style={{ background: `conic-gradient(${color} ${deg}deg, var(--muted) 0deg)` }}
    >
      <span className="grid size-full place-items-center content-center rounded-full border-[3px] border-ink bg-card">
        <span className={cn('font-display leading-none', size === 'lg' ? 'text-4xl' : 'text-lg')}>
          {value === null ? '-' : Math.round(value)}
        </span>
        {size === 'lg' && <span className="arcade-label text-[10px] text-muted-foreground">Accuracy</span>}
      </span>
    </span>
  );
}

/** Pink action (retry), like the canvas: `variant="secondary"` recolored, ink text on pink with a darker edge. */
export const PINK_BUTTON = 'bg-pink text-ink [--press-edge:#a8238d] hover:bg-pink/90';

const ORIGINS: Record<GameRecord['origin'], { label: string; tint: 'primary' | 'accent' | 'pink' | 'star' }> = {
  daily: { label: 'Quest', tint: 'primary' },
  computer: { label: 'Bot game', tint: 'accent' },
  live: { label: 'Live game', tint: 'pink' },
  import: { label: 'Imported', tint: 'star' },
};

export function OriginChip({ game }: { game: GameRecord }) {
  const origin = ORIGINS[game.origin];
  return <Chip tint={origin.tint}>{origin.label}</Chip>;
}

export function StepButtons({
  ply,
  last,
  go,
  onFlip,
  size = 'md',
}: {
  ply: number;
  last: number;
  go: (p: number) => void;
  onFlip?: () => void;
  size?: 'sm' | 'md';
}) {
  const icon = size === 'sm' ? 'icon-sm' : 'icon';
  return (
    <>
      <Tip label="Start">
        <Button size={icon} variant="secondary" onClick={() => go(0)} disabled={ply === 0} aria-label="First move">
          <ChevronFirst />
        </Button>
      </Tip>
      <Button size={icon} variant="secondary" onClick={() => go(ply - 1)} disabled={ply === 0} aria-label="Previous move">
        <ChevronLeft />
      </Button>
      <Button size={icon} variant="primary" onClick={() => go(ply + 1)} disabled={ply === last} aria-label="Next move">
        <ChevronRight />
      </Button>
      <Tip label="End">
        <Button size={icon} variant="secondary" onClick={() => go(last)} disabled={ply === last} aria-label="Last move">
          <ChevronLast />
        </Button>
      </Tip>
      {onFlip && (
        <Tip label="Flip board">
          <Button size={icon} variant="secondary" onClick={onFlip} aria-label="Flip board">
            <Repeat2 />
          </Button>
        </Tip>
      )}
    </>
  );
}

/** Progress while the engine checks the game, or the error with a retry. Nothing once done. */
export function AnalysisMeter({ analysis, className }: { analysis: GameAnalysis; className?: string }) {
  if (analysis.status === 'done') return null;
  if (analysis.status === 'error') {
    return (
      <div className={cn('flex items-center gap-2 rounded-2xl border-[3px] border-ink bg-destructive/20 p-2 pl-3', className)}>
        <span className="min-w-0 flex-1 text-sm">The check stopped: {analysis.error}</span>
        <Button size="sm" variant="secondary" onClick={analysis.retry}>
          <RotateCcw /> Retry
        </Button>
      </div>
    );
  }
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="arcade-label flex items-center gap-1.5 text-xs text-muted-foreground">
        Checking move {Math.min(analysis.done, analysis.total - 1)} of {analysis.total - 1}
        <InfoHint title="Checking your game">
          The computer looks at every position of the game once. It runs on your device, and the result is saved, so next time it opens at
          once.
        </InfoHint>
      </span>
      <Meter value={analysis.done} max={analysis.total} label="Checking the game" size="sm" />
    </div>
  );
}

const LEGEND_STEPS: HelpStep[] = SUMMARY_ORDER.map((c) => ({
  icon: <ClassBadge classification={c} />,
  title: CLASSIFICATION[c].label,
  text: CLASSIFICATION[c].explain,
}));

/** "What do the badges mean?": every move badge with its icon and a plain explanation. */
export function BadgeLegend({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="quiet" className={cn('self-start', className)} onClick={() => setOpen(true)}>
        <CircleHelp /> What do the badges mean?
      </Button>
      <HelpSheet
        open={open}
        onOpenChange={setOpen}
        title="Move badges"
        illustration="sparkles"
        intro="The computer gives every move a badge, from Brilliant down to Blunder."
        steps={LEGEND_STEPS}
      />
    </>
  );
}

/** The quality badge pinned to the corner of a square, drawn in Board8's `overlay`. */
export function SquareBadge({
  square,
  orientation,
  classification,
}: {
  square: string;
  orientation: Side;
  classification: Classification;
}) {
  const at = squareXY(square, orientation);
  if (!at) return null;
  const style = CLASSIFICATION[classification];
  // Top-right corner of the square, kept inside it because the overlay clips at the board's edge.
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute z-10 grid aspect-square w-[5.5%] min-w-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-ink text-ink"
      style={{ left: `${(at.x + 0.75) * 12.5}%`, top: `${(at.y + 0.25) * 12.5}%`, backgroundColor: style.color }}
    >
      <style.Icon className="size-[70%]" strokeWidth={3} />
    </span>
  );
}

/** A line legend under the board: what the two arrows mean. */
export function ArrowLegend() {
  return (
    <p className="arcade-label flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-5 rounded-full bg-warning" /> your move
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-5 rounded-full bg-primary" /> best move
      </span>
    </p>
  );
}

export function EvalHint() {
  return (
    <InfoHint title="The bar next to the board">
      It shows who is winning, called the <Term id="eval">eval</Term>. +2.5 means White is ahead by about two and a half pawns, -1.0 means
      Black is ahead by one pawn, and M3 means a checkmate in 3 moves.
    </InfoHint>
  );
}
