import type { TournamentView } from '@chessdc/shared';
import { Link } from '@tanstack/react-router';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Tip } from '@/ui/tooltip';
import { crossCell, formatPoints } from './format';

const SCORE_STYLE: Record<string, string> = {
  '1': 'bg-candy-green/25 text-candy-green',
  '½': 'bg-candy-sky/20 text-candy-sky',
  '0': 'bg-candy-coral/20 text-candy-coral',
};

/** Round robin grid: every player against every other, in standings order. Live games link to the board. */
export function Crosstable({ view }: { view: TournamentView }) {
  const me = useUser();
  const rows = view.standings;
  return (
    <div className="overflow-x-auto pb-1 [scrollbar-width:thin]">
      <table className="border-separate border-spacing-1 text-center font-display font-semibold">
        <thead>
          <tr>
            <th className="sr-only">Player</th>
            {rows.map((r) => (
              <th key={r.user.id} className="w-9">
                <Tip label={r.user.name}>
                  <span className="inline-flex">
                    <UserAvatar user={r.user} size="xs" />
                  </span>
                </Tip>
              </th>
            ))}
            <th className="px-1 text-xs text-muted-foreground">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.user.id}>
              <th scope="row" className="pr-1 text-left">
                <span className="flex items-center gap-1.5">
                  <UserAvatar user={row.user} size="xs" />
                  <span className={cn('max-w-24 truncate text-sm', row.user.id === me.id && 'text-primary')}>
                    {row.user.id === me.id ? 'You' : row.user.name}
                  </span>
                </span>
              </th>
              {rows.map((col) => {
                if (col.user.id === row.user.id) return <td key={col.user.id} className="size-9 rounded-lg bg-surface-3/60" />;
                const cell = crossCell(view.pairings, row.user.id, col.user.id);
                const content = cell.live ? (
                  <Link
                    to="/s/$id"
                    params={{ id: cell.sessionId ?? '' }}
                    aria-label={`Watch ${row.user.name} against ${col.user.name}`}
                    className="grid size-full place-items-center"
                  >
                    <span className="size-2.5 animate-pulse rounded-full bg-candy-sky" />
                  </Link>
                ) : (
                  <span>
                    {cell.score ?? ''}
                    {cell.forfeit && <sup className="text-[9px]">F</sup>}
                  </span>
                );
                return (
                  <td key={col.user.id} className={cn('size-9 rounded-lg bg-surface-2 text-base', cell.score && SCORE_STYLE[cell.score])}>
                    {content}
                  </td>
                );
              })}
              <td className="px-1 text-lg tabular-nums">{formatPoints(row.points)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
