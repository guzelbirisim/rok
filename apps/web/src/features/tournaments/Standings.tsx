import type { StandingRow, TournamentFormat } from '@chessdc/shared';
import { Link } from '@tanstack/react-router';
import { FlameIcon, PauseIcon, SwordsIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Illustration } from '@/ui/kit/Illustration';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Tip } from '@/ui/tooltip';
import { formatPoints } from './format';

const MEDALS = ['bg-candy-yellow text-zinc-900', 'bg-zinc-300 text-zinc-900', 'bg-candy-orange text-zinc-900'];

/** The live table: rank, player, their sheet (arena) and points. */
export function Standings({ rows, format }: { rows: StandingRow[]; format: TournamentFormat }) {
  const me = useUser();
  return (
    <ol className="flex flex-col gap-1.5">
      {rows.map((row) => {
        const mine = row.user.id === me.id;
        return (
          <motion.li
            key={row.user.id}
            layout
            transition={{ type: 'spring', stiffness: 500, damping: 40 }}
            className={cn(
              'flex items-center gap-2.5 rounded-2xl bg-surface-2 px-2.5 py-2',
              mine && 'ring-2 ring-primary/70',
              row.withdrawn && 'opacity-50',
            )}
          >
            <span
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-full bg-surface-3 font-display text-sm font-semibold tabular-nums',
                row.rank <= 3 && row.points > 0 && MEDALS[row.rank - 1],
              )}
            >
              {row.rank}
            </span>
            <UserAvatar user={row.user} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-1.5">
                <span className="truncate font-display font-semibold">{mine ? 'You' : row.user.name}</span>
                {row.onFire && (
                  <Tip label="On fire: next game counts double">
                    <Illustration name="fire" className="size-5 animate-wiggle" />
                  </Tip>
                )}
                {row.paused && <PauseIcon aria-label="Paused" className="size-4 text-muted-foreground" />}
                {row.withdrawn && <span className="text-xs font-semibold text-muted-foreground">left</span>}
              </span>
              {format === 'arena' ? <Sheet row={row} /> : <RecordLine row={row} />}
            </span>
            {row.sessionId && (
              <Tip label={mine ? 'Your game' : 'Watch'}>
                <Link
                  to="/s/$id"
                  params={{ id: row.sessionId }}
                  aria-label={mine ? 'Your game' : `Watch ${row.user.name}`}
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-candy-sky/20 text-candy-sky outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
                >
                  <SwordsIcon className="size-4" />
                </Link>
              </Tip>
            )}
            <span className="min-w-10 text-right font-display text-xl font-semibold tabular-nums">{formatPoints(row.points)}</span>
          </motion.li>
        );
      })}
    </ol>
  );
}

/** Arena scores game by game, newest last; doubled ones glow orange. */
function Sheet({ row }: { row: StandingRow }) {
  if (row.sheet.length === 0) return <span className="text-xs font-semibold text-muted-foreground">No games yet</span>;
  const recent = row.sheet.slice(-12);
  return (
    <span className="flex items-center gap-0.5 font-display text-sm leading-none font-semibold tabular-nums">
      {row.sheet.length > recent.length && <span className="text-muted-foreground">…</span>}
      {recent.map((entry, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: sheet entries are positional and append-only
          key={i}
          className={cn(
            'inline-flex items-center rounded px-0.5',
            entry.fire ? 'bg-candy-orange/20 text-candy-orange' : entry.result === 'loss' ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          {entry.points}
          {entry.fire && <FlameIcon className="size-3" />}
        </span>
      ))}
    </span>
  );
}

function RecordLine({ row }: { row: StandingRow }) {
  return (
    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
      {row.wins}W {row.draws}D {row.losses}L · SB {row.sonnebornBerger}
    </span>
  );
}
