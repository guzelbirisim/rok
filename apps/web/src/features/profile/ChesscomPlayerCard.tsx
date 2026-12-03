import type { ChesscomPlayer, ChesscomRating } from '@chessdc/shared';
import { useQuery } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { ExternalLink as ExternalIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Badge } from '@/ui/badge';
import { buttonVariants } from '@/ui/button';
import { Card } from '@/ui/card';
import { InfoHint } from '@/ui/kit';
import { EmptyState } from '@/ui/kit/EmptyState';
import { ExternalLink } from '@/ui/kit/ExternalLink';
import { IconBadge } from '@/ui/kit/IconBadge';
import { StatPill } from '@/ui/kit/StatPill';
import { type Tint, tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { TIME_CLASSES, winRate } from './chesscomView';

/** chess.com profile: avatar, title, ratings per time class and puzzle stats. */
export function ChesscomPlayerCard({ username, action }: { username: string; action?: ReactNode }) {
  const trpc = useTRPC();
  const player = useQuery(trpc.chesscom.player.queryOptions({ username }));
  if (player.isPending) return <Skeleton className="h-64 rounded-3xl" />;
  if (player.isError) {
    const notFound = player.error instanceof TRPCClientError && player.error.data?.code === 'NOT_FOUND';
    return (
      <Card>
        <EmptyState
          illustration={notFound ? 'ghost' : 'dizzyFace'}
          title={notFound ? `No player called ${username}` : "Couldn't reach chess.com"}
          description={notFound ? 'Check the spelling and try again.' : errorMessage(player.error)}
          className="py-4"
        />
      </Card>
    );
  }
  return <PlayerDetails player={player.data} action={action} />;
}

function PlayerDetails({ player, action }: { player: ChesscomPlayer; action?: ReactNode }) {
  const rated = TIME_CLASSES.filter((t) => player.ratings[t.id]);
  return (
    <Card className="gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <UserAvatar user={{ name: player.username, avatarUrl: player.avatarUrl ?? '' }} size="lg" />
        <div className="flex min-w-0 flex-1 basis-32 flex-col">
          <span className="flex min-w-0 items-center gap-2">
            {player.title && <Badge variant="danger">{player.title}</Badge>}
            <span className="truncate font-display text-2xl font-semibold">{player.username}</span>
          </span>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
            <span className="size-2.5 rounded-full bg-[#81b64c]" aria-hidden />
            chess.com
          </span>
        </div>
        <div className="flex items-center gap-2">
          {action}
          <ExternalLink href={player.url} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
            <ExternalIcon /> Open
          </ExternalLink>
        </div>
      </div>
      <div className="-mb-2 flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
        Ratings
        <InfoHint title="What's a rating?">
          <p>A number for how well someone plays. Winning makes it go up, losing makes it go down.</p>
          <p className="mt-2">chess.com keeps one for each speed:</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            <li>
              <b>Bullet</b>: under 3 minutes each
            </li>
            <li>
              <b>Blitz</b>: 3 to 10 minutes each
            </li>
            <li>
              <b>Rapid</b>: 10 minutes or more
            </li>
            <li>
              <b>Daily</b>: a day or more for every move
            </li>
          </ul>
          <p className="mt-2">
            Best is their highest ever. W, L and D are wins, losses and draws; the % counts a draw as half a win. Puzzle rush is the most
            puzzles solved in one timed run.
          </p>
        </InfoHint>
      </div>
      {rated.length > 0 ? (
        <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
          {rated.map((t) => (
            <RatingTile key={t.id} label={t.label} icon={<t.icon />} tint={t.tint} rating={player.ratings[t.id]!} />
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground">No rated games yet.</p>
      )}
      {(player.puzzleRushBest !== null || player.tacticsHighest !== null) && (
        <div className="flex flex-wrap gap-2">
          {player.puzzleRushBest !== null && (
            <StatPill illustration="dash" value={player.puzzleRushBest} label="puzzle rush" tint="orange" />
          )}
          {player.tacticsHighest !== null && <StatPill illustration="brain" value={player.tacticsHighest} label="puzzles" tint="pink" />}
        </div>
      )}
    </Card>
  );
}

function RatingTile({ label, icon, tint, rating }: { label: string; icon: ReactNode; tint: Tint; rating: ChesscomRating }) {
  const rate = winRate(rating);
  return (
    <div
      style={tintStyle(tint)}
      className="flex items-center gap-3 rounded-2xl bg-[color-mix(in_oklab,var(--tint)_12%,var(--card))] p-3 ring-1 ring-[color-mix(in_oklab,var(--tint)_35%,transparent)]"
    >
      <IconBadge icon={icon} tint={tint} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-2">
          <span className="font-display text-2xl leading-none font-semibold tabular-nums">{rating.rating}</span>
          <span className="text-sm font-semibold text-muted-foreground">{label}</span>
        </span>
        <span className="truncate text-xs font-semibold text-muted-foreground tabular-nums">
          {rating.best !== null && <>Best {rating.best} · </>}
          <span className="text-candy-green">{rating.win}W</span> <span className="text-candy-coral">{rating.loss}L</span>{' '}
          <span className="text-candy-sky">{rating.draw}D</span>
          {rate !== null && <> · {rate}%</>}
        </span>
      </div>
    </div>
  );
}
