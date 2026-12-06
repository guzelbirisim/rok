import { Trans, useLingui } from '@lingui/react/macro';
import type { StandingRow, TournamentFormat } from '@rok/shared';
import { Link } from '@tanstack/react-router';
import { FlameIcon, PauseIcon, SwordsIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Tip } from '@/ui/tooltip';
import { formatPoints } from './format';

const RANK_COLORS = ['text-primary', 'text-accent', 'text-warning'];
/** Rows that move with a spring when ranks change; a longer table just updates. */
const ANIMATE_UP_TO = 30;

/** The live table: rank, player, their sheet (arena) or record (round robin), and points. */
export function Standings({ rows, format, className }: { rows: StandingRow[]; format: TournamentFormat; className?: string }) {
  const { t } = useLingui();
  const me = useUser();
  const animate = rows.length <= ANIMATE_UP_TO;
  return (
    <ol className={cn('flex flex-col gap-1', className)}>
      {rows.map((row) => {
        const mine = row.user.id === me.id;
        const name = row.user.name;
        return (
          <motion.li
            key={row.user.id}
            layout={animate}
            transition={animate ? { type: 'spring', stiffness: 500, damping: 40 } : { duration: 0 }}
            className={cn(
              'flex min-h-13 items-center gap-2.5 rounded-[14px] border-2 border-transparent px-2 py-1.5 sm:gap-4 sm:px-3',
              mine && 'border-accent bg-[color-mix(in_oklab,var(--accent)_12%,var(--card))]',
              row.withdrawn && 'opacity-50',
            )}
          >
            <span
              className={cn(
                'w-6 shrink-0 text-center font-display text-xl',
                row.rank <= 3 && row.points > 0 ? RANK_COLORS[row.rank - 1] : 'text-muted-foreground',
              )}
            >
              {row.rank}
            </span>
            <UserAvatar user={row.user} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
              <span className="flex min-w-0 items-center gap-1.5 sm:w-28 sm:shrink-0">
                <span className="truncate font-extrabold">{mine ? t`You` : name}</span>
                {row.paused && <PauseIcon aria-label={t`Paused`} className="size-4 shrink-0 text-muted-foreground" />}
                {row.withdrawn && (
                  <span className="text-xs font-semibold text-muted-foreground">
                    <Trans context="left the tournament">left</Trans>
                  </span>
                )}
              </span>
              {format === 'arena' ? <Sheet row={row} /> : <RecordLine row={row} />}
            </span>
            {row.sessionId && (
              <Tip label={mine ? t`Your game` : t`Watch`}>
                <Link
                  to="/s/$id"
                  params={{ id: row.sessionId }}
                  aria-label={mine ? t`Your game` : t`Watch ${name}`}
                  className="grid size-8 shrink-0 place-items-center rounded-[10px] border-2 border-ink bg-accent text-ink outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
                >
                  <SwordsIcon className="size-4" />
                </Link>
              </Tip>
            )}
            <span className="min-w-10 text-right font-display text-2xl tabular-nums">{formatPoints(row.points)}</span>
          </motion.li>
        );
      })}
    </ol>
  );
}

/** Tile color per game score: lime win, yellow draw, orange when it counted double on fire, dark for a loss. */
function tileClass(points: number, fire: boolean): string {
  if (fire && points > 0) return 'bg-warning text-ink';
  if (points >= 2) return 'bg-primary text-ink';
  if (points > 0) return 'bg-star text-ink';
  return 'bg-ink text-muted-foreground';
}

/** Arena scores game by game, newest last, then a flame while on fire. */
function Sheet({ row }: { row: StandingRow }) {
  const { t } = useLingui();
  if (row.sheet.length === 0)
    return (
      <span className="text-xs font-semibold text-muted-foreground">
        <Trans>No games yet</Trans>
      </span>
    );
  const recent = row.sheet.slice(-10);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {row.sheet.length > recent.length && <span className="text-muted-foreground">…</span>}
      {recent.map((entry, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: sheet entries are positional and append-only
          key={i}
          className={cn(
            'grid size-6 place-items-center rounded-[7px] border-2 border-ink text-xs font-black tabular-nums',
            tileClass(entry.points, entry.fire),
          )}
        >
          {entry.points}
        </span>
      ))}
      {row.onFire && (
        <Tip label={t`On fire: wins count double`}>
          <FlameIcon aria-label={t`On fire`} className="size-5 animate-wiggle fill-warning text-star" />
        </Tip>
      )}
    </span>
  );
}

function RecordLine({ row }: { row: StandingRow }) {
  const { wins, draws, losses, sonnebornBerger } = row;
  return (
    <span className="text-xs font-semibold text-muted-foreground tabular-nums">
      <Trans>
        {wins}W {draws}D {losses}L · SB {sonnebornBerger}
      </Trans>
    </span>
  );
}
