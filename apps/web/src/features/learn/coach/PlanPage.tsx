import { msg, plural } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { type PlanItemView, type PlanView, WEAK_SPOT_TITLES, WEAK_SPOTS_MIN_GAMES, type WeakSpotsView } from '@rok/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSubscription } from '@trpc/tanstack-react-query';
import { ArrowLeft, Check, Flame, GraduationCap, Puzzle, Shield } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLearnSummary } from '@/app/shell/learnSummary';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';
import { IconBadge } from '@/ui/kit/IconBadge';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import type { Tint } from '@/ui/kit/tints';
import { Skeleton } from '@/ui/skeleton';
import { barTint, itemLook } from './planView';

const ITEM_LOOK: Record<PlanItemView['kind'], { icon: ReactNode; tint: Tint; button: 'accent' | 'primary' | 'secondary' }> = {
  puzzles: { icon: <Puzzle />, tint: 'sky', button: 'accent' },
  lesson: { icon: <GraduationCap />, tint: 'green', button: 'primary' },
  skill: { icon: <GraduationCap />, tint: 'green', button: 'primary' },
  drill: { icon: <GraduationCap />, tint: 'orange', button: 'primary' },
  course: { icon: <GraduationCap />, tint: 'yellow', button: 'primary' },
  training: { icon: <Shield />, tint: 'pink', button: 'secondary' },
};

/** Your weak spots and this week's plan (canvas 05). Refreshes itself when the coach finishes a game. */
export function PlanPage() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  useLearnSummary(t`Your weak spots`);
  const spots = useQuery(trpc.learn.coach.weakSpots.queryOptions());
  const plan = useQuery(trpc.learn.coach.plan.queryOptions());
  useSubscription(
    trpc.learn.coach.changes.subscriptionOptions(undefined, {
      onData: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.learn.coach.weakSpots.queryKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.learn.coach.plan.queryKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.learn.overview.queryKey() });
      },
    }),
  );

  if (spots.isError) return <LoadError error={spots.error} notFoundTitle={t`Weak spots`} onRetry={() => void spots.refetch()} />;

  return (
    <div className="flex flex-col gap-3 pt-1">
      <div className="flex flex-col gap-1">
        <span className="arcade-label text-sm text-accent">
          <Trans>From your last 20 games</Trans>
        </span>
        <h1 className="arcade-title text-[28px] leading-[0.95] md:text-[38px] [@media(max-height:639px)]:text-[30px]">
          <Trans>Your weak spots</Trans>
        </h1>
      </div>
      {spots.isPending ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : spots.data.spots ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-2">
            <SpotBars data={spots.data} />
            <p className="text-xs font-bold text-muted-foreground">
              <Trans>Scores come from the reviews of your games and update after each one.</Trans>
            </p>
          </div>
          {/* Phones: the plan's buttons come first, the bars explain them below. */}
          <div className="flex flex-col gap-3 max-lg:order-first">
            {plan.data?.items ? <PlanPanel plan={plan.data} /> : <Skeleton className="h-72 rounded-3xl" />}
            <StreakNote streak={plan.data?.practiceStreak ?? 0} />
          </div>
        </div>
      ) : (
        <NotYet data={spots.data} />
      )}
    </div>
  );
}

function SpotBars({ data }: { data: WeakSpotsView }) {
  const { t, i18n } = useLingui();
  return (
    <div className="arcade-panel flex flex-col gap-3 p-4">
      {data.spots!.map((s) => {
        const title = i18n._(WEAK_SPOT_TITLES[s.id]);
        return (
          <div
            key={s.id}
            className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_2.5rem] items-center gap-3 max-sm:grid-cols-[minmax(0,1fr)_2.5rem]"
          >
            <span className="flex min-w-0 flex-col">
              <span className="arcade-label text-sm">{title}</span>
              {s.caption && <span className="text-[11px] font-bold leading-tight text-muted-foreground">{s.caption}</span>}
            </span>
            <Meter
              value={s.score ?? 0}
              tint={s.score === null ? 'primary' : barTint(s.score)}
              label={t`${title} score`}
              className="max-sm:order-last max-sm:col-span-2"
            />
            <span className="arcade-label text-right text-base tabular-nums">{s.score ?? '-'}</span>
          </div>
        );
      })}
    </div>
  );
}

function PlanPanel({ plan }: { plan: PlanView }) {
  const { i18n } = useLingui();
  const minutes = plan.minutes;
  return (
    <div className="arcade-panel flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="arcade-label text-sm text-accent">
          <Trans>This week's plan</Trans>
        </span>
        <span className="text-xs font-bold text-muted-foreground">
          {plan.done ? <Trans>All done. See you Monday!</Trans> : <Plural value={minutes} one="about # minute" other="about # minutes" />}
        </span>
      </div>
      <ol className="flex flex-col gap-2.5">
        {plan.items!.map((item, i) => {
          const look = itemLook(item, i18n);
          const style = ITEM_LOOK[item.kind];
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the three steps of a fixed weekly plan
            <li key={i} className="flex items-center gap-3 rounded-[16px] border-3 border-ink bg-background/40 p-2.5">
              <span className="arcade-label w-4 text-center text-base text-muted-foreground">{i + 1}</span>
              <IconBadge icon={style.icon} tint={style.tint} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="arcade-label line-clamp-2 text-sm leading-tight">{look.title}</span>
                <span className="text-[11px] font-bold leading-tight text-muted-foreground">{look.sub}</span>
              </span>
              {item.done ? (
                <span className="flex items-center gap-1 text-xs font-bold text-primary">
                  <Check className="size-4" /> <Trans context="completed">Done</Trans>
                </span>
              ) : (
                <Button asChild variant={style.button} size="sm">
                  <HrefLink href={look.href}>{look.cta}</HrefLink>
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function StreakNote({ streak }: { streak: number }) {
  return (
    <div className="arcade-panel flex items-center gap-3 px-4 py-3 text-[13px] font-bold text-muted-foreground">
      <Flame aria-hidden className={streak > 0 ? 'size-6 shrink-0 fill-warning text-star' : 'size-6 shrink-0'} />
      <span>
        {streak > 0 ? (
          <>
            <b className="text-foreground">
              <Plural value={streak} one="Practice streak: # week." other="Practice streak: # weeks." />
            </b>{' '}
            <Trans>Finish this week's plan to keep it.</Trans>
          </>
        ) : (
          <Trans>
            Finish the plan for a <b className="text-foreground">practice streak</b>, separate from your quest streak.
          </Trans>
        )}
      </span>
      <InfoHint title={msg`Practice streak`}>
        <Trans>Weeks in a row (Monday to Sunday) in which you finished all three steps of the plan.</Trans>
      </InfoHint>
    </div>
  );
}

function NotYet({ data }: { data: WeakSpotsView }) {
  const { t } = useLingui();
  const { analyzed, pending } = data;
  const min = WEAK_SPOTS_MIN_GAMES;
  const left = WEAK_SPOTS_MIN_GAMES - analyzed;
  return (
    <EmptyState
      illustration="hourglass"
      title={t`${analyzed} of ${min} games analyzed`}
      description={
        pending > 0
          ? t`The coach is looking at ${pending} of your games right now. This page updates by itself.`
          : t`${plural(left, {
              one: 'Play # more game and the coach will show what to practice, with a plan for the week.',
              other: 'Play # more games and the coach will show what to practice, with a plan for the week.',
            })}`
      }
      action={
        <div className="flex flex-wrap justify-center gap-x-2 gap-y-3">
          <Button asChild variant="primary">
            <HrefLink href="/learn/training">
              <Trans>Play a training game</Trans>
            </HrefLink>
          </Button>
          <Button asChild variant="secondary">
            <HrefLink href="/learn/practice">
              <ArrowLeft /> <Trans>Practice</Trans>
            </HrefLink>
          </Button>
        </div>
      }
    />
  );
}
