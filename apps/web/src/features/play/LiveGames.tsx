import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { SessionSummary } from '@rok/shared';
import { Link } from '@tanstack/react-router';
import { LayoutGridIcon } from 'lucide-react';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { describeSetup, modeInfo } from '../modes/registry';
import { useRoom } from '../room/RoomProvider';
import { watchSearch } from '../watch/search';
import { ShowMore, useShown } from './ShowMore';

/**
 * Games being played in this room: watch them, or jump back into yours. Your games come first (the server
 * orders them), then 3 more; Watch all has every one. Hidden while there are none.
 */
export function LiveGames({ games, total }: { games: SessionSummary[]; total: number }) {
  const room = useRoom().ref;
  const me = useUser();
  const mine = games.filter((g) => g.seats.some((s) => s.user?.id === me.id)).length;
  const { limit, more } = useShown(mine + 3);
  if (games.length === 0) return null;
  const shown = games.slice(0, limit);
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <h2 className="arcade-label flex flex-1 items-center gap-1.5 text-sm text-pink">
          <Trans>Live now</Trans>
          <Chip tint="pink">{total}</Chip>
          <InfoHint title={msg`Watching`} side="left">
            <Trans>
              Games being played in this room right now. Tap Watch to follow one live, or Watch all to see every board at once. You can see
              every move but you can't play in them.
            </Trans>
          </InfoHint>
        </h2>
        <Button asChild size="sm" variant="accent">
          <Link to="/watch" search={watchSearch(room)}>
            <LayoutGridIcon /> <Trans>Watch all</Trans>
          </Link>
        </Button>
      </div>
      {shown.map((g) => (
        <LiveGameRow key={g.id} game={g} />
      ))}
      <ShowMore shown={shown.length} listed={games.length} total={total} onMore={more} />
    </Panel>
  );
}

function LiveGameRow({ game }: { game: SessionSummary }) {
  const { t } = useLingui();
  const me = useUser();
  const ui = modeInfo(game.mode);
  const mine = game.seats.some((s) => s.user?.id === me.id);
  const teams = [...new Set(game.seats.map((s) => s.team))];
  const you = t`you`;
  const vs = t`vs`;
  const names = teams
    .map((team) =>
      game.seats
        .filter((s) => s.team === team && s.user)
        .map((s) => (s.user!.id === me.id ? you : s.user!.name))
        .join(' + '),
    )
    .filter(Boolean)
    .join(` ${vs} `);

  return (
    <div style={tintStyle(ui.tint)} className="flex min-w-0 items-center gap-3">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-bold">{names}</span>
        <span className="line-clamp-2 text-xs font-bold text-muted-foreground">
          {t(ui.label)} · <span className="text-(--tint)">{t(describeSetup(game))}</span>
        </span>
      </span>
      <Button asChild size="sm" variant={mine ? 'primary' : 'secondary'}>
        <Link to="/s/$id" params={{ id: game.id }}>
          {mine ? <Trans>Back in</Trans> : <Trans>Watch</Trans>}
        </Link>
      </Button>
    </div>
  );
}
