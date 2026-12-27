import { Trans, useLingui } from '@lingui/react/macro';
import { type MoveReview, type PositionEval, winPercent } from '@rok/rules';
import type { MouseEvent } from 'react';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit';
import { CLASSIFICATION } from './labels';
import { isKeyMoment } from './model';

interface Props {
  evals: readonly (PositionEval | undefined)[];
  reviews: readonly (MoveReview | null)[];
  /** Current position index. */
  ply: number;
  onSelect: (ply: number) => void;
  className?: string;
}

/** White's winning chances over the game as a lime line, with dots on the key moments; tap to jump there. */
function EvalGraph({ evals, reviews, ply, onSelect, className }: Props) {
  const { t } = useLingui();
  const last = reviews.length;
  if (last === 0) return null;

  const points: string[] = [];
  for (let i = 0; i < evals.length; i++) {
    const ev = evals[i];
    if (ev) points.push(`${i},${(100 - winPercent(ev.eval)).toFixed(2)}`);
  }
  const lastX = Math.max(0, evals.length - 1);
  const area = points.length ? `M0,100 L${points.join(' L')} L${lastX},100 Z` : '';

  function onClick(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * last);
    onSelect(Math.max(0, Math.min(last, x)));
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: arrow keys already step through moves on this page
    <div
      className={cn('relative h-20 w-full cursor-pointer overflow-hidden rounded-[12px] border-[3px] border-ink bg-muted', className)}
      onClick={onClick}
      role="img"
      aria-label={t`Who was winning, move by move. Tap to jump to a move.`}
    >
      <svg className="absolute inset-0 size-full" viewBox={`0 0 ${last} 100`} preserveAspectRatio="none" aria-hidden>
        {area && <path d={area} fill="rgb(255 255 255 / 0.1)" />}
        <line x1={0} x2={last} y1={50} y2={50} stroke="rgb(185 173 217 / 0.45)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        {points.length > 1 && (
          <polyline points={points.join(' ')} fill="none" stroke="var(--primary)" strokeWidth={3} vectorEffect="non-scaling-stroke" />
        )}
        <line x1={ply} x2={ply} y1={0} y2={100} stroke="white" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
      </svg>
      {reviews.map((r) => {
        const ev = evals[r ? r.index + 1 : 0];
        if (!r || !ev || !isKeyMoment(r.classification)) return null;
        return (
          <span
            key={r.index}
            className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink"
            style={{
              left: `${((r.index + 1) / last) * 100}%`,
              top: `${Math.min(92, Math.max(8, 100 - winPercent(ev.eval)))}%`,
              backgroundColor: CLASSIFICATION[r.classification].color,
            }}
          />
        );
      })}
    </div>
  );
}

/** The graph under its title and explanation. */
export function WinningGraph(props: Props) {
  const { t } = useLingui();
  return (
    <div className="flex flex-col gap-1">
      <span className="arcade-label flex items-center gap-1.5 text-xs text-muted-foreground">
        <Trans>Who was winning</Trans>
        <InfoHint title={t`The graph`}>
          <Trans>
            White's chances over the whole game: higher is better for White, lower is better for Black. Dots mark the big moments. Tap
            anywhere on it to jump there.
          </Trans>
        </InfoHint>
      </span>
      <EvalGraph {...props} />
    </div>
  );
}
