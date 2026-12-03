import type { ProfileSummary, WinLossRecord } from '@chessdc/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Handshake, Search, Settings, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { formatGameDate } from '@/features/games/gameView';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { Input } from '@/ui/input';
import { InfoHint } from '@/ui/kit';
import { Illustration } from '@/ui/kit/Illustration';
import { SectionHeader } from '@/ui/kit/SectionHeader';
import { StatPill } from '@/ui/kit/StatPill';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { ChesscomGames } from './ChesscomGames';
import { MyChesscom } from './ChesscomLink';
import { ChesscomPlayerCard } from './ChesscomPlayerCard';
import { winRate } from './chesscomView';

const USERNAME = /^[A-Za-z0-9_-]{3,25}$/;

/** A player's profile; the signed-in user's own one adds chess.com linking, lookup and settings. */
export function ProfilePage({ userId }: { userId: string }) {
  const trpc = useTRPC();
  const isMe = useSession((s) => s.user?.id === userId);
  const summary = useQuery(trpc.profile.summary.queryOptions({ userId }));

  if (summary.isPending)
    return (
      <div className="flex flex-col gap-5 pt-2">
        <Skeleton className="h-28 rounded-3xl" />
        <Skeleton className="h-40 rounded-3xl" />
      </div>
    );
  if (summary.isError) return <LoadError error={summary.error} notFoundTitle="Player not found" onRetry={() => void summary.refetch()} />;

  const s = summary.data;
  return (
    <div className="flex flex-col gap-6 pt-2">
      <Header summary={s} isMe={isMe} />
      <Records summary={s} />
      <section className="flex flex-col gap-3">
        <SectionHeader title="chess.com" illustration="chessPawn" />
        {isMe ? (
          <MyChesscom />
        ) : s.chesscom ? (
          <div className="flex flex-col gap-5">
            <ChesscomPlayerCard username={s.chesscom.username} />
            <ChesscomGames username={s.chesscom.username} />
          </div>
        ) : (
          <Card className="flex-row items-center gap-3 text-muted-foreground">
            <Illustration name="sleeping" className="size-10" />
            No chess.com account linked.
          </Card>
        )}
      </section>
      {isMe && <PlayerLookup />}
    </div>
  );
}

function Header({ summary, isMe }: { summary: ProfileSummary; isMe: boolean }) {
  const { user, activity } = summary;
  return (
    <Card className="flex-row flex-wrap items-center gap-4">
      <UserAvatar user={user} size="xl" />
      <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
        <h1 className="truncate font-display text-3xl font-semibold">{user.name}</h1>
        <span className="text-sm font-semibold text-muted-foreground">
          {activity.lastPlayedAt ? `Last game ${formatGameDate(activity.lastPlayedAt, Date.now()).toLowerCase()}` : 'No games yet'}
        </span>
      </div>
      {isMe && (
        <Button asChild variant="secondary" size="sm">
          <Link to="/settings">
            <Settings /> Settings
          </Link>
        </Button>
      )}
    </Card>
  );
}

function Records({ summary }: { summary: ProfileSummary }) {
  const { vsPeople, vsComputer, activity } = summary;
  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        title="Record"
        illustration="trophy"
        action={
          <InfoHint title="Your record">
            <p>Finished games played here on chessdc. Games that stopped early don't count.</p>
            <p className="mt-2">The % is the score: a win counts 1, a draw counts half.</p>
            <p className="mt-2">The pills below count every game you played or saved, this week, this month and ever.</p>
          </InfoHint>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <RecordCard title="vs friends" illustration="people" record={vsPeople} />
        <RecordCard title="vs computer" illustration="robot" record={vsComputer} />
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
    <Card className="gap-3 p-4">
      <div className="flex items-center gap-3">
        <Illustration name={illustration} className="size-11" />
        <div className="flex flex-1 flex-col">
          <span className="font-display text-lg font-semibold">{title}</span>
          <span className="text-sm text-muted-foreground">
            {record.games} {record.games === 1 ? 'game' : 'games'}
          </span>
        </div>
        {rate !== null && (
          <span className="font-display text-2xl font-semibold text-candy-green tabular-nums">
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
    </Card>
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
      <SectionHeader title="Look up a player" illustration="sparkles" />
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
