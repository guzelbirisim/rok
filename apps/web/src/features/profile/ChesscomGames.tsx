import type { ChesscomGameSummary, ChesscomMonth } from '@chessdc/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronDown, Download, Eye, Microscope } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { formatGameDate } from '@/features/games/gameView';
import { OutcomeBadge } from '@/features/games/OutcomeBadge';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { InfoHint } from '@/ui/kit';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';
import { IconBadge } from '@/ui/kit/IconBadge';
import { SectionHeader } from '@/ui/kit/SectionHeader';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { chesscomOpponent, chesscomOutcome, monthLabel, timeClassMeta } from './chesscomView';

const PAGE = 12;

/** Browse a chess.com player's games month by month; signed-in users can import and analyze them. */
export function ChesscomGames({ username }: { username: string }) {
  const trpc = useTRPC();
  const archives = useQuery(trpc.chesscom.archives.queryOptions({ username }));
  const [picked, setPicked] = useState<ChesscomMonth | null>(null);
  const months = archives.data?.months ?? [];
  const month = picked ?? months[0] ?? null;

  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        title="chess.com games"
        illustration="books"
        action={
          <InfoHint title="Import and Analyze">
            <p>
              <b>Import</b> copies a game into your games here, so you can replay and share it.
            </p>
            <p className="mt-2">
              <b>Analyze</b> imports it and opens the review, where the computer shows the best moves and your mistakes.
            </p>
            <p className="mt-2">Pick a month to see the games played then.</p>
          </InfoHint>
        }
      />
      {archives.isPending ? (
        <Skeleton className="h-48 rounded-3xl" />
      ) : archives.isError ? (
        <EmptyState illustration="dizzyFace" title="Couldn't load games" description={errorMessage(archives.error)} />
      ) : !month ? (
        <EmptyState illustration="sleeping" title="No games on chess.com yet" />
      ) : (
        <>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {months.map((m) => {
              const active = m.year === month.year && m.month === month.month;
              return (
                <button
                  key={`${m.year}-${m.month}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPicked(m)}
                  className={cn(
                    'shrink-0 rounded-full px-3.5 py-1.5 font-display text-sm font-semibold outline-none transition-colors focus-visible:ring-4 focus-visible:ring-ring/60',
                    active ? 'bg-accent text-accent-foreground' : 'bg-surface-2 text-muted-foreground hover:text-foreground',
                  )}
                >
                  {monthLabel(m)}
                </button>
              );
            })}
          </div>
          <MonthGames key={`${month.year}-${month.month}`} username={username} month={month} />
        </>
      )}
    </section>
  );
}

function MonthGames({ username, month }: { username: string; month: ChesscomMonth }) {
  const trpc = useTRPC();
  const games = useQuery(trpc.chesscom.games.queryOptions({ username, ...month }));
  const [shown, setShown] = useState(PAGE);
  if (games.isPending)
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-18 rounded-2xl" />
        ))}
      </div>
    );
  if (games.isError)
    return <EmptyState illustration="dizzyFace" title="Couldn't load this month" description={errorMessage(games.error)} />;
  if (games.data.games.length === 0) return <EmptyState illustration="sleeping" title="No games this month" />;
  const now = Date.now();
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {games.data.games.slice(0, shown).map((g) => (
          <li key={g.url}>
            <ChesscomGameRow game={g} username={username} month={month} now={now} />
          </li>
        ))}
      </ul>
      {shown < games.data.games.length && (
        <Button variant="secondary" size="sm" className="self-center" onClick={() => setShown((n) => n + PAGE)}>
          <ChevronDown /> Show more
        </Button>
      )}
    </div>
  );
}

function ChesscomGameRow({
  game,
  username,
  month,
  now,
}: {
  game: ChesscomGameSummary;
  username: string;
  month: ChesscomMonth;
  now: number;
}) {
  const opponent = chesscomOpponent(game, username);
  const tc = timeClassMeta(game.timeClass);
  return (
    <Card className="flex-row items-center gap-3 rounded-2xl p-2.5">
      <Tip label={tc.label}>
        <IconBadge icon={<tc.icon />} tint={tc.tint} size="sm" />
      </Tip>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-display font-semibold">
          <span className="text-muted-foreground">vs </span>
          {opponent.username} <span className="text-sm text-muted-foreground tabular-nums">({opponent.rating})</span>
        </span>
        <span className="truncate text-xs font-semibold text-muted-foreground">
          {formatGameDate(game.endedAt, now)}
          {game.opening && <> · {game.opening}</>}
        </span>
      </div>
      <OutcomeBadge outcome={chesscomOutcome(game, username)} className="hidden min-[420px]:inline-flex" />
      <GameActions game={game} username={username} month={month} />
    </Card>
  );
}

function GameActions({ game, username, month }: { game: ChesscomGameSummary; username: string; month: ChesscomMonth }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const importGame = useMutation(
    trpc.chesscom.import.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.chesscom.games.queryKey({ username, ...month }) });
        void queryClient.invalidateQueries({ queryKey: trpc.games.list.pathKey() });
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );

  if (game.importedId)
    return (
      <div className="flex shrink-0 gap-1.5">
        <Tip label="Replay">
          <Button asChild size="icon-sm" variant="secondary" aria-label="Replay">
            <Link to="/games/$id" params={{ id: game.importedId }}>
              <Eye />
            </Link>
          </Button>
        </Tip>
        <Tip label="Analyze">
          <Button asChild size="icon-sm" variant="accent" aria-label="Analyze">
            <HrefLink href={`/games/${encodeURIComponent(game.importedId)}/review`}>
              <Microscope />
            </HrefLink>
          </Button>
        </Tip>
      </div>
    );
  if (!signedIn || !game.importable) return null;

  const input = { username, url: game.url, ...month };
  return (
    <div className="flex shrink-0 gap-1.5">
      <Tip label="Import">
        <Button
          size="icon-sm"
          variant="secondary"
          aria-label="Import"
          disabled={importGame.isPending}
          onClick={() => importGame.mutate(input, { onSuccess: () => toast.success('Imported! Find it in your games.') })}
        >
          <Download />
        </Button>
      </Tip>
      <Tip label="Analyze">
        <Button
          size="icon-sm"
          variant="accent"
          aria-label="Analyze"
          disabled={importGame.isPending}
          onClick={() =>
            importGame.mutate(input, { onSuccess: ({ id }) => void navigate({ href: `/games/${encodeURIComponent(id)}/review` }) })
          }
        >
          <Microscope />
        </Button>
      </Tip>
    </div>
  );
}
