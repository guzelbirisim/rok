import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { WatchGame } from '@rok/shared';
import { EyeOffIcon, LayoutGridIcon } from 'lucide-react';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Tip } from '@/ui/tooltip';
import { GameMini } from './GameMini';
import { railFit, unitsOf } from './watchGames';

export interface GamesRailProps {
  games: WatchGame[];
  meId: string;
  receivedAt: number;
  offset: number;
  /** 'column': beside the board on wide screens. 'strip': one row above the game on phones. */
  layout: 'column' | 'strip';
  /** Heading over the column, e.g. "Other games". */
  title: string;
  selectedId?: string;
  onSelect: (game: WatchGame) => void;
  /** Opens the full grid. */
  onAll: () => void;
  /** Column only: a button that hides the rail (the game screen's "Show other games while I play"). */
  onHide?: () => void;
}

const GAP = 10;
/** Board edge in the phone strip. */
const STRIP_BOARD = 52;
/** The strip's "All games" button. */
const STRIP_BUTTON = 44;

/** Minis of other games that fit the space left beside a game: never scrolls, the rest sit behind "All games". */
export function GamesRail(props: GamesRailProps) {
  return props.layout === 'strip' ? <Strip {...props} /> : <Column {...props} />;
}

function Column({ games, meId, receivedAt, offset, title, selectedId, onSelect, onAll, onHide }: GamesRailProps) {
  const { t } = useLingui();
  const [boxRef, box] = useElementSize<HTMLDivElement>();
  const count = games.length;
  const fit = railFit(games.length, box.width, box.height, GAP);
  // Not all of them fit: with room for a few, the last place shows how many more there are.
  const shown = fit.shown < games.length && fit.shown >= 3 ? fit.shown - 1 : fit.shown;
  const hidden = fit.shown < games.length && fit.shown >= 3 ? games.length - shown : 0;
  // No room for even one mini: the header button counts the games instead.
  const countOnly = fit.shown === 0 && games.length > 0;
  return (
    <section aria-label={title} className="flex min-h-0 flex-1 flex-col gap-2 pt-1">
      <div className="flex items-center gap-2">
        <h2 className="arcade-label min-w-0 flex-1 truncate text-xs text-accent">{title}</h2>
        <Button size="sm" variant={countOnly ? 'secondary' : 'quiet'} onClick={onAll}>
          <LayoutGridIcon /> {countOnly ? t`${plural(count, { one: '# other game', other: '# other games' })}` : <Trans>All games</Trans>}
        </Button>
        {onHide && (
          <Tip label={t`Hide other games`}>
            <Button size="icon-sm" variant="quiet" aria-label={t`Hide other games`} onClick={onHide}>
              <EyeOffIcon />
            </Button>
          </Tip>
        )}
      </div>
      <div ref={boxRef} className="min-h-0 flex-1">
        {fit.shown > 0 && (
          <div className="grid items-start gap-2.5" style={{ gridTemplateColumns: `repeat(${fit.cols}, ${fit.size}px)` }}>
            {games.slice(0, shown).map((g) => (
              <GameMini
                key={g.id}
                game={g}
                size={unitsOf(g) > 1 ? (fit.size - 6) / 2 : fit.size}
                meId={meId}
                receivedAt={receivedAt}
                offset={offset}
                selected={g.id === selectedId}
                onSelect={onSelect}
              />
            ))}
            {hidden > 0 && (
              <button
                type="button"
                onClick={onAll}
                style={{ height: fit.size }}
                className="arcade-edge grid cursor-pointer place-items-center rounded-lg bg-muted text-sm font-extrabold"
              >
                <Trans>+{hidden} more</Trans>
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Strip({ games, meId, receivedAt, offset, title, selectedId, onSelect, onAll }: GamesRailProps) {
  const { t } = useLingui();
  const [rowRef, row] = useElementSize<HTMLDivElement>();
  let room = row.width - STRIP_BUTTON - GAP;
  const shown: WatchGame[] = [];
  for (const g of games) {
    const width = STRIP_BOARD * unitsOf(g) + GAP;
    if (width > room) break;
    room -= width;
    shown.push(g);
  }
  return (
    <section ref={rowRef} aria-label={title} className="flex h-[60px] shrink-0 items-center gap-2.5 overflow-hidden">
      <Button variant="secondary" size="icon" aria-label={t`All games`} className="shrink-0" onClick={onAll}>
        <LayoutGridIcon />
      </Button>
      {shown.map((g) => (
        <div key={g.id} className={cn('shrink-0', g.id === selectedId && 'rounded-md ring-3 ring-accent')}>
          <GameMini game={g} size={STRIP_BOARD} meId={meId} receivedAt={receivedAt} offset={offset} bare onSelect={onSelect} />
        </div>
      ))}
    </section>
  );
}
