import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { BOT_ANCHORS, RATING_MIN_GAMES } from '@rok/rules';
import type { RatingEstimateView } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Bot, Lock, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { loadSettings, storeSettings } from '@/features/computer/game';
import { levelStyle } from '@/lib/engine/RobotAvatar';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip, InfoHint } from '@/ui/kit';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { rulerPct, trendKind } from './ratingCard';

/** Levels shown on the ruler: Grandmaster is far off its end. */
const RULER_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8];

/** Your estimated rating on your own You page: a range on a ruler of the computer levels (issue #26). */
export function EstimatedRating() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const estimate = useQuery(trpc.rating.estimate.queryOptions());

  if (estimate.isPending) return <Skeleton className="h-48 rounded-[18px]" />;
  if (estimate.isError)
    return (
      <Panel className="flex items-center gap-3 p-4">
        <span className="min-w-0 flex-1 text-sm font-semibold">
          <Trans>Couldn't load your estimated rating.</Trans> {errorMessage(estimate.error)}
        </span>
        <Button size="sm" variant="secondary" onClick={() => void estimate.refetch()}>
          <Trans>Try again</Trans>
        </Button>
      </Panel>
    );

  const view = estimate.data;
  const skipped = view.skipped;
  const note =
    skipped > 0
      ? t`${plural(skipped, { one: "# recent game with takebacks or hints didn't count.", other: "# recent games with takebacks or hints didn't count." })}`
      : null;
  return (
    <Panel className="flex flex-col gap-3 px-4 pt-3.5 pb-4">
      <div className="flex items-center gap-2">
        <h2 className="arcade-label text-sm text-accent">
          <Trans>Estimated rating</Trans>
        </h2>
        <InfoHint title={msg`Estimated rating`}>
          <p>
            <Trans>
              A guess at the rating you'd have on a chess site, from your games against the computer levels and against friends who have an
              estimate too.
            </Trans>
          </p>
          <p className="mt-2">
            <Trans>Your real level is likely inside the range. More games make it narrower.</Trans>
          </p>
          <p className="mt-2">
            <Trans>Games with takebacks, or with 3 or more hints, don't count. 1 or 2 hints count half.</Trans>
          </p>
        </InfoHint>
        <Chip className="ml-auto">
          <Lock aria-hidden /> <Trans>Only you</Trans>
        </Chip>
      </div>
      {view.status === 'building' ? (
        <Building view={view} note={note} />
      ) : view.status === 'wide' ? (
        <Wide view={view} note={note} />
      ) : (
        <Ready view={view} note={note} />
      )}
    </Panel>
  );
}

/** Why games were left out, said under the card; null when none were. */
type Note = string | null;

function Building({ view, note }: { view: Extract<RatingEstimateView, { status: 'building' }>; note: Note }) {
  const { t } = useLingui();
  const done = RATING_MIN_GAMES - view.needed;
  const total = RATING_MIN_GAMES;
  const needed = view.needed;
  return (
    <>
      <span className="text-base font-extrabold">
        {t`${plural(needed, { one: 'Play # more game to see your estimate', other: 'Play # more games to see your estimate' })}`}
      </span>
      <div className="flex items-center gap-3">
        <Meter value={done} max={total} label={t`Games counted`} className="flex-1" />
        <span className="arcade-label shrink-0 text-xs text-muted-foreground">
          <Trans>
            {done} of {total}
          </Trans>
        </span>
      </div>
      <Footer level={null} note={note}>
        <Trans>Games against the computer and friends count. Games with takebacks don't.</Trans>
      </Footer>
    </>
  );
}

function Wide({ view, note }: { view: Extract<RatingEstimateView, { status: 'wide' }>; note: Note }) {
  const level = view.nextLevel;
  return (
    <>
      <Range low={view.low} high={view.high} dim />
      <Footer level={level} note={note}>
        <Trans>Still a wide guess. Play level {level} to narrow it down.</Trans>
      </Footer>
    </>
  );
}

function Ready({ view, note }: { view: Extract<RatingEstimateView, { status: 'ready' }>; note: Note }) {
  const { t } = useLingui();
  const counted = view.counted;
  return (
    <>
      <div className="flex flex-col gap-x-6 gap-y-3 md:flex-row md:items-center">
        <div className="flex flex-wrap items-center justify-between gap-2 md:flex-col md:items-start">
          <Range low={view.low} high={view.high} />
          {view.trend && <Trend delta={view.trend.delta} games={view.trend.games} />}
        </div>
        <Ruler low={view.low} high={view.high} rating={view.rating} next={view.nextLevel} />
      </div>
      <Footer level={view.nextLevel} note={note}>
        {t`${plural(counted, { one: 'From # game.', other: 'From # games.' })}`}
      </Footer>
    </>
  );
}

function Range({ low, high, dim = false }: { low: number; high: number; dim?: boolean }) {
  return (
    <span className={cn('arcade-title whitespace-nowrap text-[2.5rem] tabular-nums', dim && 'text-muted-foreground')}>
      {low}
      <span className="px-[0.06em] text-muted-foreground">–</span>
      {high}
    </span>
  );
}

function Trend({ delta, games }: { delta: number; games: number }) {
  const { t } = useLingui();
  const kind = trendKind(delta);
  if (kind === 'steady')
    return (
      <Chip className="bg-surface-3 text-foreground">
        <Minus aria-hidden /> {t`${plural(games, { one: 'Steady over your last game', other: 'Steady over your last # games' })}`}
      </Chip>
    );
  const change = kind === 'up' ? `+${delta}` : `−${-delta}`;
  return (
    <Chip tint={kind === 'up' ? 'primary' : 'warning'}>
      {kind === 'up' ? <TrendingUp aria-hidden /> : <TrendingDown aria-hidden />}{' '}
      {t`${plural(games, { one: `${change} in your last game`, other: `${change} in your last # games` })}`}
    </Chip>
  );
}

/** The range as a lime band on a 100-2300 scale, with the computer levels as markers. */
function Ruler({ low, high, rating, next }: { low: number; high: number; rating: number; next: number }) {
  const from = rulerPct(low);
  return (
    <div aria-hidden className="relative mx-1 h-[3.25rem] min-w-0 shrink-0 md:flex-1">
      <span className="absolute inset-x-0 top-3.5 h-3.5 rounded-full bg-ink" />
      <span
        className="absolute top-3.5 h-3.5 rounded-full bg-primary shadow-[0_0_0_3px_var(--ink),0_0_14px_rgb(184_255_60/0.6)]"
        style={{ left: `${from}%`, width: `${rulerPct(high) - from}%` }}
      />
      <span
        className="absolute top-1 h-[2.1rem] w-1.5 -translate-x-1/2 rounded-[3px] border-2 border-ink bg-white"
        style={{ left: `${rulerPct(rating)}%` }}
      />
      {RULER_LEVELS.map((level) => (
        <span
          key={level}
          className={cn(
            'absolute top-[2.15rem] grid size-[1.15rem] -translate-x-1/2 place-items-center rounded-md border-2 border-ink bg-(--tint) text-[10px] font-black text-ink',
            level === next && 'outline-2 outline-white',
          )}
          style={{ ...levelStyle(level), left: `${rulerPct(BOT_ANCHORS[level]!.rating)}%` }}
        >
          {level}
        </span>
      ))}
    </div>
  );
}

/** The note under the card, and a button that opens the bot picker on the suggested level. */
function Footer({ level, note, children }: { level: number | null; note: Note; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
      <span className="min-w-0 flex-[1_1_12rem] text-xs font-bold text-muted-foreground">
        {children}
        {note && ` ${note}`}
      </span>
      <Button asChild size="sm" variant="secondary">
        <Link to="/computer" onClick={() => level !== null && storeSettings({ ...loadSettings(), level })}>
          <Bot aria-hidden />
          {level === null ? <Trans>Play the computer</Trans> : <Trans>Play level {level}</Trans>}
        </Link>
      </Button>
    </div>
  );
}
