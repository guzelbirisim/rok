import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { RATING_POOLS } from '@rok/rules';
import type { DailyLeaderboardEntry, DailyServerStreak, DailyStarEntry, RatingBoardEntry, RatingPool } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Flame, Star } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { discordRoom } from '@/lib/discord';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit';
import { AvatarStack } from '@/ui/kit/AvatarStack';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import type { Tint } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { CATEGORY_LABEL } from '../modes/shared/timeControl';
import { ENDING_TEXT } from '../profile/questGrid';
import { ratingText } from '../rating/ratingText';
import { meBelow, serverStreakText } from './board';

type Board = 'stars' | 'ratings';
type Period = 'today' | 'week' | 'all';
type Scope = 'guild' | 'global';

const PERIODS: { id: Period; label: MessageDescriptor; caption: MessageDescriptor }[] = [
  { id: 'today', label: msg`Today`, caption: msg`Today's quest. Everyone's moves stay hidden until you finish it.` },
  { id: 'week', label: msg`This week`, caption: msg`Weekly stars reset every Monday at midnight UTC.` },
  { id: 'all', label: msg`All time`, caption: msg`Every star since the first quest.` },
];

/** Bar colors down the list, like the canvas. */
const BAR_TINTS: readonly Tint[] = ['green', 'yellow', 'sky', 'pink', 'orange', 'blue'];
const RANK_COLORS = ['text-primary', 'text-accent', 'text-warning'];
/** Tabs keep the kit's lime "on" look, a little shorter. */
const SEGMENT = 'min-h-10 px-3';

/**
 * /leaderboard: Daily quest stars (today, this week or all time, and the server streak) or player ratings by
 * speed, for this server or everyone.
 */
export function LeaderboardPage() {
  const { t } = useLingui();
  const [board, setBoard] = useState<Board>('stars');
  const [pool, setPool] = useState<RatingPool>('rapid');
  const [period, setPeriod] = useState<Period>('week');
  // Server boards need a verified Discord room; the website shows everyone.
  const [scope, setScope] = useState<Scope>(discordRoom ? 'guild' : 'global');
  const trpc = useTRPC();
  const today = useQuery({ ...trpc.daily.leaderboard.queryOptions({ scope }), enabled: board === 'stars' && period === 'today' });
  const stars = useQuery({
    ...trpc.daily.starBoard.queryOptions({ scope, period: period === 'all' ? 'all' : 'week' }),
    enabled: board === 'stars' && period !== 'today',
  });
  const ratings = useQuery({ ...trpc.rating.board.queryOptions({ scope, pool }), enabled: board === 'ratings' });
  const starsActive = period === 'today' ? today : stars;
  const active = board === 'ratings' ? ratings : starsActive;
  const serverStreak = board === 'stars' ? (starsActive.data?.serverStreak ?? null) : null;
  const scopeLabel = scope === 'guild' ? t`This server` : t`Everyone`;
  const shown = PERIODS.find((p) => p.id === period)!;
  const boardLabel = t(board === 'ratings' ? CATEGORY_LABEL[pool] : shown.label);

  return (
    <div className="grid items-start gap-5 pt-1 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)] lg:gap-6">
      <div className="flex min-w-0 flex-col gap-4">
        <h1 className="arcade-title flex items-center gap-2 text-3xl sm:text-4xl">
          <Trans>Leaderboard</Trans>
          <InfoHint title={t`Leaderboard`}>
            {board === 'ratings' ? (
              <>
                <p>
                  <Trans>
                    Ratings from rated Classic games. A "?" means the rating is still settling, so it has no place yet. A few more games fix
                    that.
                  </Trans>
                </p>
                <p className="mt-2">
                  <Trans>Each Discord server also has its own ratings, from the games played there.</Trans>
                </p>
              </>
            ) : (
              <Trans>
                Stars from the Daily quest: 1 for a win, 2 with 85 accuracy, 3 with 95. The streak is days in a row you played it, win or
                lose.
              </Trans>
            )}
          </InfoHint>
        </h1>
        <ToggleGroup
          type="single"
          value={board}
          onValueChange={(v) => {
            if (v) setBoard(v as Board);
          }}
          className="grid grid-cols-2"
          aria-label={t`Board`}
        >
          <ToggleGroupItem value="stars" className={SEGMENT}>
            <Trans>Quest stars</Trans>
          </ToggleGroupItem>
          <ToggleGroupItem value="ratings" className={SEGMENT}>
            <Trans>Ratings</Trans>
          </ToggleGroupItem>
        </ToggleGroup>
        {board === 'ratings' ? (
          <ToggleGroup
            type="single"
            value={pool}
            onValueChange={(v) => {
              if (v) setPool(v as RatingPool);
            }}
            className="grid grid-cols-[repeat(3,minmax(min-content,1fr))]"
            aria-label={t`Speed`}
          >
            {RATING_POOLS.map((p) => (
              <ToggleGroupItem key={p} value={p} className={SEGMENT}>
                {t(CATEGORY_LABEL[p])}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : (
          <ToggleGroup
            type="single"
            value={period}
            onValueChange={(v) => {
              if (v) setPeriod(v as Period);
            }}
            className="grid grid-cols-[repeat(3,minmax(min-content,1fr))]"
            aria-label={t`Period`}
          >
            {PERIODS.map((p) => (
              <ToggleGroupItem key={p.id} value={p.id} className={SEGMENT}>
                {t(p.label)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        {discordRoom && (
          <ToggleGroup
            type="single"
            value={scope}
            onValueChange={(v) => {
              if (v) setScope(v as Scope);
            }}
            className="grid grid-cols-2"
            aria-label={t`Who`}
          >
            <ToggleGroupItem value="guild" className={SEGMENT}>
              <Trans>This server</Trans>
            </ToggleGroupItem>
            <ToggleGroupItem value="global" className={SEGMENT}>
              <Trans>Everyone</Trans>
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        {serverStreak && <ServerStreak streak={serverStreak} />}
        <p className="text-xs font-bold text-muted-foreground">
          {board === 'ratings' ? <Trans>Win rated Classic games to climb.</Trans> : t(shown.caption)}
        </p>
      </div>

      <Panel className="flex min-w-0 flex-col gap-1 p-3 sm:p-5">
        <div className="flex items-center justify-between gap-3 px-1 pb-2">
          {/* Wraps instead of cutting off: "Esta semana · Todos" doesn't fit one line at 360px. */}
          <h2 className="arcade-label min-w-0 text-sm text-balance text-accent">
            {boardLabel}&nbsp;· {scopeLabel}
          </h2>
          <span className="shrink-0 text-xs font-bold text-muted-foreground">
            {board === 'ratings' ? <Trans>rating</Trans> : period === 'today' ? <Trans>result</Trans> : <Trans>stars · streak</Trans>}
          </span>
        </div>
        {active.isPending ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 rounded-xl" />
            ))}
          </div>
        ) : active.isError ? (
          <EmptyState
            illustration="dizzyFace"
            title={t`Couldn't load the board`}
            description={errorMessage(active.error)}
            action={
              <div className="flex flex-wrap justify-center gap-x-2 gap-y-3">
                <Button onClick={() => void active.refetch()}>
                  <Trans>Try again</Trans>
                </Button>
                {scope === 'guild' && (
                  <Button variant="secondary" onClick={() => setScope('global')}>
                    <Trans>Show everyone</Trans>
                  </Button>
                )}
              </div>
            }
          />
        ) : board === 'ratings' ? (
          ratings.data && <RatingRows entries={ratings.data.entries} me={ratings.data.me} />
        ) : period === 'today' && today.data ? (
          <TodayRows
            entries={today.data.entries}
            me={today.data.me}
            revealed={today.data.revealed}
            playing={today.data.playing}
            playingCount={today.data.playingCount}
            finishedCount={today.data.finishedCount}
          />
        ) : stars.data ? (
          <StarRows entries={stars.data.entries} me={stars.data.me} />
        ) : null}
      </Panel>
    </div>
  );
}

function ServerStreak({ streak }: { streak: DailyServerStreak }) {
  const { t, i18n } = useLingui();
  const lit = streak.days > 0;
  return (
    <Panel className="flex flex-col gap-2 p-4">
      <span className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        <Trans>Server streak</Trans>
        <InfoHint title={t`Server streak`}>
          <Trans>Days in a row on which at least one person in this server played the Daily quest, win or lose.</Trans>
        </InfoHint>
      </span>
      <span className="flex items-center gap-2">
        <Flame aria-hidden className={cn('size-10', lit ? 'fill-warning text-star' : 'fill-surface-3 text-muted-foreground')} />
        <span className={cn('font-display text-5xl leading-none', lit ? 'text-warning' : 'text-muted-foreground')}>{streak.days}</span>
      </span>
      <span className="text-xs font-bold text-muted-foreground">{serverStreakText(i18n, streak)}</span>
    </Panel>
  );
}

function Row({ rank, mine, children }: { rank: number | null; mine: boolean; children: ReactNode }) {
  return (
    <li
      className={cn(
        'flex min-h-14 items-center gap-3 rounded-[14px] border-2 border-transparent px-2 py-1.5 sm:gap-4 sm:px-3',
        mine && 'border-accent bg-[color-mix(in_oklab,var(--accent)_12%,var(--card))]',
      )}
    >
      <span
        className={cn('w-6 shrink-0 text-center font-display text-xl', rank && rank <= 3 ? RANK_COLORS[rank - 1] : 'text-muted-foreground')}
      >
        {rank ?? '·'}
      </span>
      {children}
    </li>
  );
}

function StarRows({ entries, me }: { entries: DailyStarEntry[]; me: DailyStarEntry | null }) {
  const { t } = useLingui();
  const myId = useUser().id;
  if (entries.length === 0)
    return (
      <EmptyState
        illustration="sleeping"
        title={t`No stars yet`}
        description={t`Clear a Daily quest to get on the board.`}
        action={
          <Button asChild>
            <Link to="/daily">
              <Trans>Play today's quest</Trans>
            </Link>
          </Button>
        }
      />
    );
  const max = Math.max(1, ...entries.map((e) => e.stars));
  const below = meBelow(entries, me);
  const row = (e: DailyStarEntry, i: number) => (
    <Row key={e.user.id} rank={e.rank} mine={e.user.id === myId}>
      <UserAvatar user={e.user} size="sm" />
      <span className="w-16 min-w-0 shrink truncate font-extrabold sm:w-28">{e.user.id === myId ? t`You` : e.user.name}</span>
      <Meter
        value={e.stars}
        max={max}
        tint={BAR_TINTS[i % BAR_TINTS.length]}
        size="sm"
        label={t`${plural(e.stars, { one: '# star', other: '# stars' })}`}
        className="hidden min-w-0 flex-1 min-[420px]:block"
      />
      <span className="ml-auto flex w-12 shrink-0 items-center justify-end gap-1 font-display text-lg min-[420px]:ml-0">
        <Star aria-hidden className="size-4 fill-star text-ink" />
        {e.stars}
      </span>
      <span
        className={cn(
          'flex w-12 shrink-0 items-center gap-0.5 text-sm font-black',
          e.streak > 0 ? 'text-warning' : 'text-muted-foreground',
        )}
      >
        <Flame aria-hidden className={cn('size-4', e.streak > 0 ? 'fill-warning text-star' : 'fill-surface-3')} />
        <span className="sr-only">{t`${plural(e.streak, { one: '# day streak', other: '# day streak' })}`}</span>
        <span aria-hidden>x{e.streak}</span>
      </span>
    </Row>
  );
  return (
    <ol className="flex flex-col gap-1">
      {entries.map(row)}
      {below && (
        <>
          <li aria-hidden className="py-1 text-center text-muted-foreground">
            ⋯
          </li>
          {row(below, entries.length)}
        </>
      )}
    </ol>
  );
}

function RatingRows({ entries, me }: { entries: RatingBoardEntry[]; me: RatingBoardEntry | null }) {
  const { t } = useLingui();
  const myId = useUser().id;
  if (entries.length === 0)
    return (
      <EmptyState
        illustration="sleeping"
        title={t`No ratings yet`}
        description={t`Play a rated Classic game at this speed to get on the board.`}
        action={
          <Button asChild>
            <Link to="/play">
              <Trans>Play</Trans>
            </Link>
          </Button>
        }
      />
    );
  const below = meBelow(entries, me);
  const row = (e: RatingBoardEntry) => (
    <Row key={e.user.id} rank={e.rank} mine={e.user.id === myId}>
      <UserAvatar user={e.user} size="sm" />
      <Link to="/u/$id" params={{ id: e.user.id }} className="min-w-0 flex-1 truncate font-extrabold hover:underline">
        {e.user.id === myId ? t`You` : e.user.name}
      </Link>
      <span className="hidden shrink-0 text-sm font-bold text-muted-foreground min-[420px]:inline">
        {t`${plural(e.games, { one: '# game', other: '# games' })}`}
      </span>
      <span className={cn('w-20 shrink-0 text-right font-display text-xl tabular-nums', e.provisional && 'text-muted-foreground')}>
        {ratingText(e)}
      </span>
    </Row>
  );
  return (
    <ol className="flex flex-col gap-1">
      {entries.map(row)}
      {below && (
        <>
          <li aria-hidden className="py-1 text-center text-muted-foreground">
            ⋯
          </li>
          {row(below)}
        </>
      )}
    </ol>
  );
}

function TodayRows({
  entries,
  me,
  revealed,
  playing,
  playingCount,
  finishedCount,
}: {
  entries: DailyLeaderboardEntry[];
  me: DailyLeaderboardEntry | null;
  revealed: boolean;
  playing: { id: string; name: string; avatarUrl: string }[];
  /** Everyone still playing; `playing` lists the first 50. */
  playingCount: number;
  /** Everyone who finished; `entries` lists the first 50. */
  finishedCount: number;
}) {
  const { t } = useLingui();
  const myId = useUser().id;
  const below = meBelow(entries, me);
  const rest = finishedCount - entries.length;
  const row = (e: DailyLeaderboardEntry) => (
    <Row key={e.user.id} rank={e.rank} mine={e.user.id === myId}>
      <UserAvatar user={e.user} size="sm" />
      <span className="min-w-0 flex-1 truncate font-extrabold">{e.user.id === myId ? t`You` : e.user.name}</span>
      {e.result ? (
        <>
          <span className="hidden text-sm font-bold text-muted-foreground min-[420px]:inline">
            {e.status === 'won' ? t`${plural(e.result.playerMoves, { one: '# move', other: '# moves' })}` : t(ENDING_TEXT[e.result.ending])}
          </span>
          <Stars value={e.result.stars ?? 0} size="sm" />
        </>
      ) : (
        <span className={cn('text-sm font-bold', e.status === 'won' ? 'text-primary' : 'text-muted-foreground')}>
          {e.status === 'won' ? <Trans>Cleared</Trans> : <Trans>Not cleared</Trans>}
        </span>
      )}
    </Row>
  );
  return (
    <div className="flex flex-col gap-3">
      {!revealed && (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-muted px-3 py-2">
          <span className="min-w-0 flex-1 text-sm font-bold text-muted-foreground">
            <Trans>Finish today's quest to see everyone's moves and stars.</Trans>
          </span>
          <Button asChild size="sm">
            <Link to="/daily">
              <Trans>Play</Trans>
            </Link>
          </Button>
        </div>
      )}
      {entries.length === 0 ? (
        <EmptyState
          illustration="hourglass"
          title={t`Nobody finished yet`}
          description={t`Be the first to clear today's quest!`}
          className="py-4"
        />
      ) : (
        <ol className="flex flex-col gap-1">
          {entries.map(row)}
          {below && row(below)}
        </ol>
      )}
      {finishedCount > entries.length && (
        <p className="px-2 text-sm font-bold text-muted-foreground">
          <Trans>and {rest} more finished</Trans>
        </p>
      )}
      {playingCount > 0 && (
        <div className="flex items-center gap-2 px-2 text-sm font-bold text-muted-foreground">
          <AvatarStack users={playing} total={playingCount} max={6} size="xs" />
          <Plural value={playingCount} one="# is playing now" other="# are playing now" />
        </div>
      )}
    </div>
  );
}
