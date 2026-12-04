import type { DailyHistory, DailyHistoryDay, ProfileSummary, WinLossRecord } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Flame, Handshake, History, Link2, Search, Settings, Trophy, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { formatGameDate } from '@/features/games/gameView';
import { LoadError } from '@/features/games/LoadError';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { InfoHint } from '@/ui/kit';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { StatPill } from '@/ui/kit/StatPill';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { ChesscomGames } from './ChesscomGames';
import { ChesscomPlayerCard } from './ChesscomPlayerCard';
import { winRate } from './chesscomView';
import { type GridCell, questCellLabel, questDayText, questWeeks } from './questGrid';

const USERNAME = /^[A-Za-z0-9_-]{3,25}$/;
/** Six weeks of quests in the calendar, like the canvas. */
const WEEKS = 6;

/** A player's profile. Your own one ("You") adds your quests, links to history, the leaderboard and settings, and a chess.com lookup. */
export function ProfilePage({ userId }: { userId: string }) {
  const trpc = useTRPC();
  const isMe = useSession((s) => s.user?.id === userId);
  const summary = useQuery(trpc.profile.summary.queryOptions({ userId }));
  const history = useQuery({ ...trpc.daily.history.queryOptions({ days: WEEKS * 7 }), enabled: isMe });

  if (summary.isPending)
    return (
      <div className="flex flex-col gap-5 pt-1">
        <Skeleton className="h-20 rounded-[18px]" />
        <Skeleton className="h-72 rounded-[18px]" />
      </div>
    );
  if (summary.isError) return <LoadError error={summary.error} notFoundTitle="Player not found" onRetry={() => void summary.refetch()} />;

  const s = summary.data;
  return (
    <div className="flex flex-col gap-6 pt-1">
      <Header summary={s} isMe={isMe} history={history.data ?? null} />
      {isMe && (
        <Quests
          history={history.data ?? null}
          loading={history.isPending}
          error={history.isError ? history.error : null}
          onRetry={() => void history.refetch()}
        />
      )}
      <Records summary={s} />
      <section className="flex flex-col gap-3">
        <h2 className="arcade-label text-sm text-accent">Chess.com</h2>
        {s.chesscom ? (
          <div className="flex flex-col gap-5">
            <ChesscomPlayerCard username={s.chesscom.username} />
            <ChesscomGames username={s.chesscom.username} />
          </div>
        ) : isMe ? (
          <Panel className="flex items-center gap-3 p-4">
            <Link2 className="size-6 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1 text-sm font-semibold text-muted-foreground">
              Link your chess.com account to show your rating here and import your games.
            </span>
            <Button asChild size="sm" variant="accent">
              <Link to="/settings">Link</Link>
            </Button>
          </Panel>
        ) : (
          <Panel className="flex items-center gap-3 p-4 text-sm font-semibold text-muted-foreground">
            <Illustration name="sleeping" className="size-10" />
            No chess.com account linked.
          </Panel>
        )}
      </section>
      {isMe && <PlayerLookup />}
    </div>
  );
}

function Header({ summary, isMe, history }: { summary: ProfileSummary; isMe: boolean; history: DailyHistory | null }) {
  const { user, activity } = summary;
  const subtitle =
    isMe && history
      ? `${history.stats.quests} ${history.stats.quests === 1 ? 'quest' : 'quests'} · ${history.stats.stars} stars · best streak x${history.stats.bestStreak}`
      : activity.lastPlayedAt
        ? `Last game ${formatGameDate(activity.lastPlayedAt, Date.now()).toLowerCase()}`
        : 'No games yet';
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <UserAvatar user={user} size="xl" />
      <div className="flex min-w-0 flex-1 basis-48 flex-col">
        <h1 className="arcade-title truncate text-3xl sm:text-4xl">{isMe ? 'You' : user.name}</h1>
        <span className="text-sm font-bold text-muted-foreground">
          {isMe && <span className="text-foreground">{user.name} · </span>}
          {subtitle}
        </span>
      </div>
      {isMe && (
        <nav aria-label="More about you" className="flex flex-wrap gap-x-2 gap-y-3">
          <Button asChild variant="secondary" size="sm">
            <Link to="/games">
              <History /> Your games
            </Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link to="/leaderboard">
              <Trophy /> Leaderboard
            </Link>
          </Button>
          <Button asChild variant="secondary" size="icon-sm" aria-label="Settings">
            <Link to="/settings">
              <Settings />
            </Link>
          </Button>
        </nav>
      )}
    </header>
  );
}

function Quests({
  history,
  loading,
  error,
  onRetry,
}: {
  history: DailyHistory | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (loading)
    return (
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,23rem)]">
        <Skeleton className="h-80 rounded-[18px]" />
        <Skeleton className="h-80 rounded-[18px]" />
      </div>
    );
  if (!history)
    return (
      <Panel className="flex items-center gap-3 p-4">
        <Illustration name="dizzyFace" className="size-10" />
        <span className="min-w-0 flex-1 text-sm font-semibold">Couldn't load your quests. {errorMessage(error)}</span>
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </Panel>
    );
  const weeks = questWeeks(history.days, WEEKS);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,23rem)]">
      <div className="flex min-w-0 flex-col gap-3">
        <Panel className="flex flex-col items-center gap-5 p-5 sm:flex-row sm:justify-center sm:gap-10">
          <div className="flex flex-col items-center">
            <span className="flex items-center gap-1">
              <Flame
                aria-hidden
                className={cn('size-12', history.stats.streak > 0 ? 'fill-warning text-star' : 'fill-surface-3 text-muted-foreground')}
              />
              <span
                className={cn('font-display text-6xl leading-none', history.stats.streak > 0 ? 'text-warning' : 'text-muted-foreground')}
              >
                {history.stats.streak}
              </span>
            </span>
            <span className="arcade-label flex items-center gap-1 text-xs text-muted-foreground">
              Day streak
              <InfoHint title="Day streak">Days in a row you cleared the Daily quest. A day you miss or lose starts it again.</InfoHint>
            </span>
          </div>
          <QuestCalendar weeks={weeks} />
        </Panel>
        <p className="text-xs font-bold text-muted-foreground">
          Each square is a day: the number is your stars, ✕ is a quest you didn't clear, empty is missed.
        </p>
      </div>
      <PastQuests days={history.days} />
    </div>
  );
}

const STAR_CELLS: Record<number, string> = {
  3: 'bg-primary text-ink',
  2: 'bg-accent text-ink',
  1: 'bg-star text-ink',
  0: 'bg-warning text-ink',
};

function QuestCalendar({ weeks }: { weeks: GridCell[][] }) {
  return (
    <ol aria-label="Your last six weeks of quests" className="flex gap-1.5 sm:gap-2">
      {weeks.map((week) => (
        <li key={week[0]!.date}>
          <ol className="flex flex-col gap-1.5 sm:gap-2">
            {week.map((cell) => (
              <li key={cell.date} aria-label={questCellLabel(cell)}>
                <CalendarCell cell={cell} />
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  );
}

function CalendarCell({ cell }: { cell: GridCell }) {
  const { day } = cell;
  const box = 'grid size-8 place-items-center rounded-[9px] text-xs font-black sm:size-9';
  // Before the first quest or after today: a faint square keeps the calendar's shape.
  if (!day) return <span className={cn(box, 'bg-white/4')} />;
  if (day.state === 'today' || day.state === 'playing')
    return <span className={cn(box, 'border-2 border-dashed border-primary')}>{day.state === 'playing' ? '…' : ''}</span>;
  if (day.state === 'missed') return <span className={cn(box, 'arcade-edge bg-muted')} />;
  const stars = day.stars ?? 0;
  return (
    <span className={cn(box, 'arcade-edge shadow-[0_2px_0_var(--ink)]', STAR_CELLS[day.state === 'won' ? stars : 0])}>
      {day.state === 'won' ? stars : <X className="size-4" strokeWidth={3} aria-hidden />}
    </span>
  );
}

function PastQuests({ days }: { days: DailyHistoryDay[] }) {
  const past = days.filter((d) => d.state !== 'today').slice(0, 8);
  return (
    <Panel className="flex flex-col p-4">
      <div className="flex items-center justify-between pb-2">
        <h2 className="arcade-label text-sm text-accent">Past quests</h2>
        <Link to="/leaderboard" className="arcade-label text-xs text-accent hover:underline">
          More stats
        </Link>
      </div>
      {past.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <Illustration name="calendar" className="size-14" float />
          <span className="text-sm font-semibold text-muted-foreground">Your quests show up here.</span>
          <Button asChild size="sm">
            <Link to="/daily">Play today's quest</Link>
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col">
          {past.map((d) => (
            <li key={d.number} className="flex min-h-12 items-center gap-3 border-ink border-t-2 py-2">
              <span className="w-14 shrink-0 font-display text-lg">#{d.number}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-muted-foreground">{questDayText(d)}</span>
              <QuestDayAction day={d} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function QuestDayAction({ day }: { day: DailyHistoryDay }) {
  if (day.state === 'playing')
    return (
      <Button asChild size="sm">
        <Link to="/daily">Continue</Link>
      </Button>
    );
  // A missed quest has no game; a lost one can be practiced in its review.
  if (day.state === 'failed' && day.gameId)
    return (
      <Button asChild size="sm" variant="secondary">
        <Link to="/games/$id/review" params={{ id: day.gameId }}>
          Practice
        </Link>
      </Button>
    );
  if (day.state === 'missed') return null;
  const stars = <Stars value={day.stars ?? 0} size="sm" />;
  return day.gameId ? (
    <Link to="/games/$id" params={{ id: day.gameId }} aria-label={`Replay quest ${day.number}`} className="rounded-md hover:opacity-80">
      {stars}
    </Link>
  ) : (
    stars
  );
}

function Records({ summary }: { summary: ProfileSummary }) {
  const { vsPeople, vsComputer, activity } = summary;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2">
        <span className="arcade-label text-sm text-accent">Record</span>
        <InfoHint title="Record">
          <p>Finished games played here on Rok. Games that stopped early don't count.</p>
          <p className="mt-2">The % is the score: a win counts 1, a draw counts half.</p>
          <p className="mt-2">The pills below count every game you played or saved, this week, this month and ever.</p>
        </InfoHint>
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <RecordCard title="vs friends" illustration="people" record={vsPeople} />
        <RecordCard title="vs bots" illustration="robot" record={vsComputer} />
      </div>
      <div className="flex flex-wrap gap-2">
        <StatPill illustration="fire" value={activity.last7Days} label="this week" tint="orange" />
        <StatPill illustration="calendar" value={activity.last30Days} label="this month" tint="sky" />
        <StatPill illustration="books" value={activity.total} label="all time" tint="grape" />
      </div>
    </section>
  );
}

function RecordCard({ title, illustration, record }: { title: string; illustration: IllustrationName; record: WinLossRecord }) {
  const rate = winRate({ win: record.wins, loss: record.losses, draw: record.draws });
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <Illustration name={illustration} className="size-11" />
        <div className="flex flex-1 flex-col">
          <span className="arcade-label text-sm">{title}</span>
          <span className="text-sm text-muted-foreground">
            {record.games} {record.games === 1 ? 'game' : 'games'}
          </span>
        </div>
        {rate !== null && (
          <span className="font-display text-2xl text-primary tabular-nums">
            {rate}
            <span className="text-base">%</span>
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <StatPill illustration="trophy" value={record.wins} label="wins" tint="green" />
        <StatPill icon={<X strokeWidth={3} />} value={record.losses} label="losses" tint="coral" />
        <StatPill icon={<Handshake />} value={record.draws} label="draws" tint="sky" />
      </div>
    </Panel>
  );
}

function PlayerLookup() {
  const [query, setQuery] = useState('');
  const [username, setUsername] = useState<string | null>(null);
  const valid = USERNAME.test(query.trim());

  function submit(e: FormEvent) {
    e.preventDefault();
    if (valid) setUsername(query.trim());
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="arcade-label text-sm text-accent">Look up a chess.com player</h2>
      <form onSubmit={submit} className="flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Any chess.com username"
          aria-label="chess.com username to look up"
          autoComplete="off"
          spellCheck={false}
          className="flex-1"
        />
        <Button type="submit" size="icon" aria-label="Look up" disabled={!valid}>
          <Search />
        </Button>
      </form>
      {username && (
        <div key={username} className="flex flex-col gap-5">
          <ChesscomPlayerCard username={username} />
          <ChesscomGames username={username} />
        </div>
      )}
    </section>
  );
}
