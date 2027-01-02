import { Trans, useLingui } from '@lingui/react/macro';
import type { RatingPoint, RatingPool } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, type PointerEvent, useState } from 'react';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Skeleton } from '@/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { CATEGORY_LABEL } from '../modes/shared/timeControl';
import { type HistoryRange, indexAt, inRange, scaleOf, xOf, yOf } from './historyChart';
import { changeText, TIER_LOOK } from './ratingText';

/** A player's rating at one speed, game by game: drag or use the arrow keys to see what each game did. */
export default function HistoryDialog({
  userId,
  scope,
  pool,
  onClose,
}: {
  userId: string;
  scope: 'guild' | 'global';
  pool: RatingPool;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const [range, setRange] = useState<HistoryRange>('all');
  const [openedAt] = useState(Date.now);
  const history = useQuery(trpc.rating.history.queryOptions({ userId, scope, pool }));
  const speed = t(CATEGORY_LABEL[pool]);
  const points = history.data ? inRange(history.data, range, openedAt) : [];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            <Trans>{speed} rating history</Trans>
          </DialogTitle>
          <DialogDescription>
            <Trans>Slide over the graph to see each game.</Trans>
          </DialogDescription>
        </DialogHeader>
        <ToggleGroup
          type="single"
          value={String(range)}
          onValueChange={(v) => v && setRange(v === 'all' ? 'all' : (Number(v) as HistoryRange))}
          aria-label={t`Time range`}
          className="grid grid-cols-3 gap-2"
        >
          <ToggleGroupItem value="30" className="min-h-9 whitespace-nowrap px-1 py-1 text-xs">
            <Trans>30 days</Trans>
          </ToggleGroupItem>
          <ToggleGroupItem value="90" className="min-h-9 whitespace-nowrap px-1 py-1 text-xs">
            <Trans>90 days</Trans>
          </ToggleGroupItem>
          <ToggleGroupItem value="all" className="min-h-9 whitespace-nowrap px-1 py-1 text-xs">
            <Trans context="time range">All</Trans>
          </ToggleGroupItem>
        </ToggleGroup>
        {history.isPending ? (
          <Skeleton className="h-64 rounded-[14px]" />
        ) : history.isError ? (
          <p className="text-sm font-semibold text-muted-foreground">{errorMessage(history.error)}</p>
        ) : points.length === 0 ? (
          <p className="grid h-64 place-items-center text-center text-sm font-semibold text-muted-foreground">
            <Trans>No rated games in this time.</Trans>
          </p>
        ) : (
          // A new range starts at its latest game again.
          <Chart key={range} points={points} speed={speed} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Chart({ points, speed }: { points: RatingPoint[]; speed: string }) {
  const { t, i18n } = useLingui();
  const [at, setAt] = useState(points.length - 1);
  const scale = scaleOf(points.map((p) => p.rating));
  const n = points.length;
  const shown = points[at]!;
  const { rating, change, opponent } = shown;
  const date = i18n.date(new Date(shown.at), { dateStyle: 'medium' });
  const delta = changeText(0, change);
  const name = opponent?.name ?? '';
  const left = xOf(at, n);
  const total = changeText(
    0,
    points.reduce((sum, p) => sum + p.change, 0),
  );

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(indexAt(((e.clientX - box.left) / box.width) * 100, n));
  };
  const step = (e: KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.min(n - 1, Math.max(0, to)));
  };
  return (
    <>
      <div className="flex gap-2">
        {/* The ratings at the top and bottom edge. */}
        <div
          aria-hidden
          className="flex flex-col justify-between py-0.5 text-right text-[11px] font-bold text-muted-foreground tabular-nums"
        >
          <span>{scale.high}</span>
          <span>{scale.low}</span>
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label={t`${speed} rating by game`}
          aria-valuemin={1}
          aria-valuemax={n}
          aria-valuenow={at + 1}
          aria-valuetext={`${date}: ${rating} (${delta})`}
          onKeyDown={step}
          onPointerMove={follow}
          onPointerDown={follow}
          className="relative h-44 min-w-0 flex-1 cursor-crosshair touch-pan-y rounded-[12px] border-3 border-ink bg-ink/50 outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
        >
          {scale.tiers.map(({ id, from }) => (
            <span
              key={id}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed pl-1.5 text-[10px] leading-4 font-extrabold opacity-70"
              style={{ top: `${yOf(from, scale)}%`, color: TIER_LOOK[id].color, borderColor: 'currentColor' }}
            >
              {t(TIER_LOOK[id].name)}
            </span>
          ))}
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <polyline
              points={points.map((p, i) => `${xOf(i, n)},${yOf(p.rating, scale)}`).join(' ')}
              fill="none"
              stroke="var(--primary)"
              strokeWidth={3}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent/60"
            style={{ left: `${left}%` }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-3 border-ink bg-accent"
            style={{ left: `${left}%`, top: `${yOf(rating, scale)}%` }}
          />
        </div>
      </div>
      <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 rounded-[14px] bg-muted p-3">
        <span className="flex items-baseline gap-2">
          <span className="font-display text-2xl leading-none tabular-nums">{rating}</span>
          <span
            className={cn('font-black tabular-nums', change > 0 ? 'text-primary' : change < 0 ? 'text-warning' : 'text-muted-foreground')}
          >
            {delta}
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col text-sm leading-tight font-bold">
          {opponent && (
            <span className="truncate">
              <Trans>vs {name}</Trans>
            </span>
          )}
          <span className="text-xs font-semibold text-muted-foreground">{date}</span>
        </span>
        <HrefLink href={`/games/${shown.gameId}`} className="w-full text-sm font-bold text-accent underline sm:w-auto">
          <Trans>Open the game</Trans>
        </HrefLink>
      </div>
      <p className="text-center text-xs font-bold text-muted-foreground tabular-nums">
        <Trans>Over these games: {total}</Trans>
      </p>
    </>
  );
}
