import { Trans, useLingui } from '@lingui/react/macro';
import type { TournamentView } from '@rok/shared';
import { Link } from '@tanstack/react-router';
import { useMediaQuery } from '@/lib/useMediaQuery';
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

/**
 * Round robin results: every player against every other, in standings order. Live games link to the board.
 * A grid where it fits; on phones a list per player, so nothing hides off to the side.
 */
export function Crosstable({ view }: { view: TournamentView }) {
  const { t } = useLingui();
  const me = useUser();
  const grid = useMediaQuery('(min-width: 768px)');
  const rows = view.standings;
  if (!grid)
    return (
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.user.id} className="flex flex-col gap-1.5 rounded-[12px] bg-muted p-2">
            <span className="flex items-center gap-2">
              <UserAvatar user={row.user} size="xs" />
              <span className={cn('min-w-0 flex-1 truncate font-extrabold', row.user.id === me.id && 'text-primary')}>
                {row.user.id === me.id ? t`You` : row.user.name}
              </span>
              <span className="font-display text-lg tabular-nums">{formatPoints(row.points)}</span>
            </span>
            <span className="flex flex-wrap gap-1.5">
              {rows
                .filter((col) => col.user.id !== row.user.id)
                .map((col) => {
                  const cell = crossCell(view.pairings, row.user.id, col.user.id);
                  const opponent = col.user.name;
                  const label = (
                    <>
                      <span className="max-w-20 truncate">{col.user.id === me.id ? t`vs you` : t`vs ${opponent}`}</span>
                      <span className="font-display">{cell.live ? t`live` : (cell.score ?? '·')}</span>
                      {cell.forfeit && <sup className="text-[9px]">F</sup>}
                    </>
                  );
                  const chip = cn(
                    'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold',
                    cell.score ? SCORE_STYLE[cell.score] : 'bg-surface-2 text-muted-foreground',
                  );
                  return cell.live && cell.sessionId ? (
                    <Link key={col.user.id} to="/s/$id" params={{ id: cell.sessionId }} className={cn(chip, 'text-candy-sky')}>
                      {label}
                    </Link>
                  ) : (
                    <span key={col.user.id} className={chip}>
                      {label}
                    </span>
                  );
                })}
            </span>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="pb-1">
      <table className="border-separate border-spacing-1 text-center font-display font-semibold">
        <thead>
          <tr>
            <th className="sr-only">
              <Trans>Player</Trans>
            </th>
            {rows.map((r) => (
              <th key={r.user.id} className="w-9">
                <Tip label={r.user.name}>
                  <span className="inline-flex">
                    <UserAvatar user={r.user} size="xs" />
                  </span>
                </Tip>
              </th>
            ))}
            <th className="px-1 text-xs text-muted-foreground">
              <Trans>Pts</Trans>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.user.id}>
              <th scope="row" className="pr-1 text-left">
                <span className="flex items-center gap-1.5">
                  <UserAvatar user={row.user} size="xs" />
                  <span className={cn('max-w-24 truncate text-sm', row.user.id === me.id && 'text-primary')}>
                    {row.user.id === me.id ? t`You` : row.user.name}
                  </span>
                </span>
              </th>
              {rows.map((col) => {
                if (col.user.id === row.user.id) return <td key={col.user.id} className="size-9 rounded-lg bg-surface-3/60" />;
                const cell = crossCell(view.pairings, row.user.id, col.user.id);
                const player = row.user.name;
                const opponent = col.user.name;
                const content = cell.live ? (
                  <Link
                    to="/s/$id"
                    params={{ id: cell.sessionId ?? '' }}
                    aria-label={t`Watch ${player} against ${opponent}`}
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
