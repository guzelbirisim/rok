import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { Classification, Side } from '@rok/rules';
import type { GameRecord } from '@rok/shared';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, CircleHelp, Repeat2, RotateCcw } from 'lucide-react';
import { type SVGProps, useState } from 'react';
import { squareXY } from '@/boards/boardMarks';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip, HelpSheet, InfoHint, Meter, Term } from '@/ui/kit';
import type { HelpStep } from '@/ui/kit/HelpSheet';
import { Tip } from '@/ui/tooltip';
import { CLASSIFICATION, SUMMARY_ORDER } from './labels';
import type { GameAnalysis } from './useGameAnalysis';

/** A move type's icon. Annotation marks ("!!") are drawn as one, so they scale with the badge. */
function BadgeIcon({ classification, ...props }: { classification: Classification } & SVGProps<SVGSVGElement>) {
  const { Icon, mark } = CLASSIFICATION[classification];
  if (Icon) return <Icon {...props} />;
  return (
    <svg viewBox="0 0 24 24" aria-hidden {...props}>
      <text
        x={12}
        y={13}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={mark.length > 1 ? 19 : 24}
        fontWeight={900}
        letterSpacing={-1}
        fill="currentColor"
      >
        {mark}
      </text>
    </svg>
  );
}

/** Round badge for a move quality: its color, an ink outline and its icon. `decorative` when its name stands next to it. */
export function ClassBadge({
  classification,
  size = 'md',
  decorative,
}: {
  classification: Classification;
  size?: 'xs' | 'sm' | 'md';
  decorative?: boolean;
}) {
  const { t } = useLingui();
  const style = CLASSIFICATION[classification];
  const box = {
    xs: 'size-6 border-2 [&_svg]:size-3.5',
    sm: 'size-8 border-[3px] [&_svg]:size-4',
    md: 'size-11 border-[3px] [&_svg]:size-6',
  }[size];
  return (
    <span
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t(style.label) })}
      className={cn('grid shrink-0 place-items-center rounded-full border-ink text-ink', box)}
      style={{ backgroundColor: style.color }}
    >
      <BadgeIcon classification={classification} strokeWidth={2.75} />
    </span>
  );
}

/** Accuracy as a chunky ring with the number in Bungee. */
export function AccuracyRing({ value, color, size = 'lg' }: { value: number | null; color: string; size?: 'sm' | 'lg' }) {
  const { t } = useLingui();
  const deg = (value ?? 0) * 3.6;
  const rounded = Math.round(value ?? 0);
  return (
    <span
      role="img"
      aria-label={value === null ? t`Accuracy not ready yet` : t`Accuracy ${rounded}`}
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
        {size === 'lg' && (
          <span className="arcade-label text-[10px] text-muted-foreground">
            <Trans>Accuracy</Trans>
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * Text with a move in it ("Rg1 is the best move") for a Bungee title: Bungee only has capitals, so the
 * move is set in Rubik and kept as written (Rg1, not RG1).
 */
export function WithSan({ text, san }: { text: string; san: string }) {
  const at = san ? text.indexOf(san) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="font-sans font-extrabold normal-case">{san}</span>
      {text.slice(at + san.length)}
    </>
  );
}

/** Pink action (retry), like the canvas: `variant="secondary"` recolored, ink text on pink with a darker edge. */
export const PINK_BUTTON = 'bg-pink text-ink [--press-edge:#a8238d] hover:bg-pink/90';

/** A button label that wraps to more lines (Turkish runs long) instead of overflowing its column; add the size's `min-h-*`. */
export const WRAPPING = 'h-auto min-w-0 whitespace-normal py-2 leading-tight text-balance';

const ORIGINS: Record<GameRecord['origin'], { label: MessageDescriptor; tint: 'primary' | 'accent' | 'pink' | 'star' }> = {
  daily: { label: msg`Quest`, tint: 'primary' },
  computer: { label: msg`Bot game`, tint: 'accent' },
  live: { label: msg`Live game`, tint: 'pink' },
  import: { label: msg`Imported`, tint: 'star' },
};

export function OriginChip({ game }: { game: GameRecord }) {
  const { t } = useLingui();
  const origin = ORIGINS[game.origin];
  return <Chip tint={origin.tint}>{t(origin.label)}</Chip>;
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
  const { t } = useLingui();
  const icon = size === 'sm' ? 'icon-sm' : 'icon';
  return (
    <>
      <Tip label={t({ message: 'Start', context: 'replay' })}>
        <Button size={icon} variant="secondary" onClick={() => go(0)} disabled={ply === 0} aria-label={t`First move`}>
          <ChevronFirst />
        </Button>
      </Tip>
      <Button size={icon} variant="secondary" onClick={() => go(ply - 1)} disabled={ply === 0} aria-label={t`Previous move`}>
        <ChevronLeft />
      </Button>
      <Button size={icon} variant="primary" onClick={() => go(ply + 1)} disabled={ply === last} aria-label={t`Next move`}>
        <ChevronRight />
      </Button>
      <Tip label={t`End`}>
        <Button size={icon} variant="secondary" onClick={() => go(last)} disabled={ply === last} aria-label={t`Last move`}>
          <ChevronLast />
        </Button>
      </Tip>
      {onFlip && (
        <Tip label={t`Flip board`}>
          <Button size={icon} variant="secondary" onClick={onFlip} aria-label={t`Flip board`}>
            <Repeat2 />
          </Button>
        </Tip>
      )}
    </>
  );
}

/** Progress while the engine checks the game, or the error with a retry. Nothing once done. */
export function AnalysisMeter({ analysis, className }: { analysis: GameAnalysis; className?: string }) {
  const { t } = useLingui();
  if (analysis.status === 'done') return null;
  if (analysis.status === 'error') {
    const error = analysis.error;
    return (
      <div className={cn('flex items-center gap-2 rounded-2xl border-[3px] border-ink bg-destructive/20 p-2 pl-3', className)}>
        <span className="min-w-0 flex-1 text-sm">
          <Trans>The check stopped: {error}</Trans>
        </span>
        <Button size="sm" variant="secondary" onClick={analysis.retry}>
          <RotateCcw /> <Trans>Retry</Trans>
        </Button>
      </div>
    );
  }
  const move = Math.min(analysis.done, analysis.total - 1);
  const moves = analysis.total - 1;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="arcade-label flex items-center gap-1.5 text-xs text-muted-foreground">
        <Trans>
          Checking move {move} of {moves}
        </Trans>
        <InfoHint title={t`Checking your game`}>
          <Trans>
            The computer looks at every position of the game once. It runs on your device, and the result is saved, so next time it opens at
            once.
          </Trans>
        </InfoHint>
      </span>
      <Meter value={analysis.done} max={analysis.total} label={t`Checking the game`} size="sm" />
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
        <CircleHelp /> <Trans>What do the badges mean?</Trans>
      </Button>
      <HelpSheet
        open={open}
        onOpenChange={setOpen}
        title={msg`Move badges`}
        illustration="sparkles"
        intro={msg`The computer gives every move a badge, from Brilliant down to Blunder.`}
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
      <BadgeIcon classification={classification} className="size-[70%]" strokeWidth={3} />
    </span>
  );
}

/** A line legend under the board: what the two arrows mean. */
export function ArrowLegend() {
  return (
    <p className="arcade-label flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-5 rounded-full bg-warning" /> <Trans>your move</Trans>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-5 rounded-full bg-primary" /> <Trans>best move</Trans>
      </span>
    </p>
  );
}

export function EvalHint() {
  const { t } = useLingui();
  return (
    <InfoHint title={t`The bar next to the board`}>
      <Trans>
        It shows who is winning, called the <Term id="eval">eval</Term>. +2.5 means White is ahead by about two and a half pawns, -1.0 means
        Black is ahead by one pawn, and M3 means a checkmate in 3 moves.
      </Trans>
    </InfoHint>
  );
}
