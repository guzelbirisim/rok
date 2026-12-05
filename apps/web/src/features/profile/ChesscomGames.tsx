import { Trans, useLingui } from '@lingui/react/macro';
import type { ChesscomGameSummary, ChesscomMonth } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronDown, Download, Eye, Microscope } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { formatGameDate } from '@/features/games/gameView';
import { OutcomeBadge } from '@/features/games/OutcomeBadge';
import { errorMessage, useTRPC } from '@/lib/trpc';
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
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const archives = useQuery(trpc.chesscom.archives.queryOptions({ username }));
  const [picked, setPicked] = useState<ChesscomMonth | null>(null);
  const months = archives.data?.months ?? [];
  const month = picked ?? months[0] ?? null;

  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        title={t`chess.com games`}
        illustration="books"
        action={
          <InfoHint title={t`Import and Analyze`}>
            <p>
              <Trans>
                <b>Import</b> copies a game into your games here, so you can replay and share it.
              </Trans>
            </p>
            <p className="mt-2">
              <Trans>
                <b>Analyze</b> imports it and opens the review, where the computer shows the best moves and your mistakes.
              </Trans>
            </p>
            <p className="mt-2">
              <Trans>Pick a month to see the games played then.</Trans>
            </p>
          </InfoHint>
        }
      />
      {archives.isPending ? (
        <Skeleton className="h-48 rounded-3xl" />
      ) : archives.isError ? (
        <EmptyState illustration="dizzyFace" title={t`Couldn't load games`} description={errorMessage(archives.error)} />
      ) : !month ? (
        <EmptyState illustration="sleeping" title={t`No games on chess.com yet`} />
      ) : (
        <>
          {/* A dropdown, not a sideways-scrolling row: years of months don't fit, and hidden scrolling goes unnoticed. */}
          <label className="flex items-center gap-2 self-start">
            <span className="arcade-label text-xs text-muted-foreground">
              <Trans>Month</Trans>
            </span>
            <select
              value={`${month.year}-${month.month}`}
              onChange={(e) => setPicked(months.find((m) => `${m.year}-${m.month}` === e.target.value) ?? null)}
              className="arcade-edge arcade-label h-10 rounded-[12px] bg-card px-3 text-sm text-foreground outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
            >
              {months.map((m) => (
                <option key={`${m.year}-${m.month}`} value={`${m.year}-${m.month}`}>
                  {monthLabel(i18n, m)}
                </option>
              ))}
            </select>
          </label>
          <MonthGames key={`${month.year}-${month.month}`} username={username} month={month} />
        </>
      )}
    </section>
  );
}

function MonthGames({ username, month }: { username: string; month: ChesscomMonth }) {
  const { t } = useLingui();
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
    return <EmptyState illustration="dizzyFace" title={t`Couldn't load this month`} description={errorMessage(games.error)} />;
  if (games.data.games.length === 0) return <EmptyState illustration="sleeping" title={t`No games this month`} />;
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
          <ChevronDown /> <Trans>Show more</Trans>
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
  const { t, i18n } = useLingui();
  const opponent = chesscomOpponent(game, username);
  const tc = timeClassMeta(game.timeClass);
  const name = opponent.username;
  const rating = opponent.rating;
  return (
    <Card className="flex-row items-center gap-3 rounded-2xl p-2.5">
      <Tip label={t(tc.label)}>
        <IconBadge icon={<tc.icon />} tint={tc.tint} size="sm" />
      </Tip>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-display font-semibold">
          <Trans>
            <span className="text-muted-foreground">vs </span>
            {name} <span className="text-sm text-muted-foreground tabular-nums">({rating})</span>
          </Trans>
        </span>
        <span className="truncate text-xs font-semibold text-muted-foreground">
          {formatGameDate(i18n, game.endedAt, now)}
          {game.opening && <> · {game.opening}</>}
        </span>
      </div>
      <OutcomeBadge outcome={chesscomOutcome(game, username)} className="hidden min-[420px]:inline-flex" />
      <GameActions game={game} username={username} month={month} />
    </Card>
  );
}

function GameActions({ game, username, month }: { game: ChesscomGameSummary; username: string; month: ChesscomMonth }) {
  const { t } = useLingui();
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
        <Tip label={t`Replay`}>
          <Button asChild size="icon-sm" variant="secondary" aria-label={t`Replay`}>
            <Link to="/games/$id" params={{ id: game.importedId }}>
              <Eye />
            </Link>
          </Button>
        </Tip>
        <Tip label={t`Analyze`}>
          <Button asChild size="icon-sm" variant="accent" aria-label={t`Analyze`}>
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
      <Tip label={t`Import`}>
        <Button
          size="icon-sm"
          variant="secondary"
          aria-label={t`Import`}
          disabled={importGame.isPending}
          onClick={() => importGame.mutate(input, { onSuccess: () => toast.success(t`Imported! Find it in your games.`) })}
        >
          <Download />
        </Button>
      </Tip>
      <Tip label={t`Analyze`}>
        <Button
          size="icon-sm"
          variant="accent"
          aria-label={t`Analyze`}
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
