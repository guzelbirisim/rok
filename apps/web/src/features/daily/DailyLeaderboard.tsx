import type { DailyLeaderboardEntry } from '@chessdc/shared';
import { useQuery } from '@tanstack/react-query';
import { Check, Globe, Timer, Users, X } from 'lucide-react';
import { useState } from 'react';
import { discordRoom } from '@/lib/discord';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Card } from '@/ui/card';
import { InfoHint } from '@/ui/kit';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Illustration } from '@/ui/kit/Illustration';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/ui/tabs';
import { formatDuration } from './daily';

type Scope = 'guild' | 'global';

/** Who did best on one day: this Discord server or everyone. */
export function DailyLeaderboard({ number }: { number: number }) {
  // The server board needs a verified Discord room; the website only has the global one.
  const [scope, setScope] = useState<Scope>(discordRoom ? 'guild' : 'global');
  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Illustration name="trophy" className="size-9" />
        <h2 className="flex flex-1 items-center gap-2 font-display text-xl font-semibold">
          Leaderboard
          <InfoHint title="How it ranks">Wins come first. Then fewer moves, then less thinking time.</InfoHint>
        </h2>
        {discordRoom && (
          <Tabs value={scope} onValueChange={(v) => setScope(v as Scope)}>
            <TabsList>
              <TabsTrigger value="guild">
                <Users /> This server
              </TabsTrigger>
              <TabsTrigger value="global">
                <Globe /> Everyone
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
      </div>
      <Board number={number} scope={scope} />
    </Card>
  );
}

function Board({ number, scope }: { number: number; scope: Scope }) {
  const trpc = useTRPC();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const query = useQuery({ ...trpc.daily.leaderboard.queryOptions({ scope, number }), enabled: signedIn });
  if (!signedIn) return <p className="text-sm text-muted-foreground">Sign in to see who's on top.</p>;
  if (query.isPending) {
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-12 rounded-2xl" />
        ))}
      </div>
    );
  }
  if (query.isError) return <p className="text-sm text-muted-foreground">{errorMessage(query.error)}</p>;
  const { entries, me } = query.data;
  if (entries.length === 0) {
    return <EmptyState illustration="sleeping" title="Nobody yet" description="Be the first on the board!" className="py-4" />;
  }
  const meOutside = me && !entries.some((e) => e.user.id === me.user.id);
  return (
    <ol className="flex flex-col gap-1.5">
      {entries.map((e) => (
        <Row key={e.user.id} entry={e} mine={e.user.id === me?.user.id} />
      ))}
      {meOutside && (
        <>
          <li aria-hidden className="text-center text-muted-foreground">
            ...
          </li>
          <Row entry={me} mine />
        </>
      )}
    </ol>
  );
}

const MEDALS = ['#ffd23f', '#c9d3e6', '#e0995e'];

function Row({ entry, mine }: { entry: DailyLeaderboardEntry; mine: boolean }) {
  const won = entry.status === 'won';
  const medal = won ? MEDALS[entry.rank - 1] : undefined;
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-2xl bg-white/3 px-2 py-1.5 ring-2 ring-transparent',
        mine && 'bg-[color-mix(in_oklab,var(--mode-daily)_16%,transparent)] ring-mode-daily/60',
        !won && 'opacity-75',
      )}
    >
      <span
        className="grid size-8 shrink-0 place-items-center rounded-full font-display font-bold tabular-nums"
        style={medal ? { backgroundColor: medal, color: '#1b1f33' } : undefined}
      >
        {entry.rank}
      </span>
      <UserAvatar user={entry.user} size="sm" />
      <span className="min-w-0 flex-1 truncate font-semibold">{entry.user.name}</span>
      <span
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full',
          won ? 'bg-candy-green text-white' : 'bg-white/10 text-muted-foreground',
        )}
        title={won ? 'Won' : 'Not this time'}
      >
        {won ? <Check className="size-4" strokeWidth={3} /> : <X className="size-4" strokeWidth={3} />}
      </span>
      <span className="w-10 text-right font-display font-semibold tabular-nums" title="Moves">
        {entry.playerMoves}
      </span>
      <span className="hidden w-16 items-center justify-end gap-1 text-sm text-muted-foreground tabular-nums min-[420px]:inline-flex">
        <Timer className="size-3.5" /> {formatDuration(entry.timeMs)}
      </span>
    </li>
  );
}
