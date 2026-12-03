import type { MouseEvent } from 'react';
import { type MoveReview, type PositionEval, winPercent } from './analysis';
import { CLASSIFICATION, isKeyMoment } from './labels';

interface Props {
  evals: readonly (PositionEval | undefined)[];
  reviews: readonly (MoveReview | null)[];
  /** Current position index. */
  ply: number;
  onSelect: (ply: number) => void;
}

/** White's winning chances over the game, with dots on the key moments; click to jump there. */
export function EvalGraph({ evals, reviews, ply, onSelect }: Props) {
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
      className="relative h-20 w-full cursor-pointer overflow-hidden rounded-2xl bg-[#2b2f45] sm:h-24"
      onClick={onClick}
      role="img"
      aria-label="Evaluation graph. Click to jump to a move."
    >
      <svg className="absolute inset-0 size-full" viewBox={`0 0 ${last} 100`} preserveAspectRatio="none" aria-hidden>
        {area && <path d={area} fill="#f4f1ff" />}
        <line x1={0} x2={last} y1={50} y2={50} stroke="rgb(140 150 200 / 0.6)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <line x1={ply} x2={ply} y1={0} y2={100} stroke="var(--candy-grape)" strokeWidth={3} vectorEffect="non-scaling-stroke" />
      </svg>
      {reviews.map((r) => {
        const ev = evals[r ? r.index + 1 : 0];
        if (!r || !ev || !isKeyMoment(r.classification)) return null;
        return (
          <span
            key={r.index}
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#2b2f45]"
            style={{
              left: `${((r.index + 1) / last) * 100}%`,
              top: `${100 - winPercent(ev.eval)}%`,
              backgroundColor: CLASSIFICATION[r.classification].color,
            }}
          />
        );
      })}
    </div>
  );
}
