import type { SessionSummary } from '@rok/shared';
import { Link } from '@tanstack/react-router';
import { LayoutGridIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { describeSetup, modeInfo } from '../modes/registry';
import { useRoom } from '../room/RoomProvider';
import { watchSearch } from '../watch/search';

/** Games being played in this room: watch them, or jump back into yours. Hidden while there are none. */
export function LiveGames({ games }: { games: SessionSummary[] }) {
  const room = useRoom().ref;
  if (games.length === 0) return null;
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <h2 className="arcade-label flex flex-1 items-center gap-1.5 text-sm text-pink">
          Live now
          <InfoHint title="Watching" side="left">
            Games being played in this room right now. Tap Watch to follow one live, or Watch all to see every board at once. You can see
            every move but you can't play in them.
          </InfoHint>
        </h2>
        <Button asChild size="sm" variant="accent">
          <Link to="/watch" search={watchSearch(room)}>
            <LayoutGridIcon /> Watch all
          </Link>
        </Button>
      </div>
      {games.map((g) => (
        <LiveGameRow key={g.id} game={g} />
      ))}
    </Panel>
  );
}

function LiveGameRow({ game }: { game: SessionSummary }) {
  const me = useUser();
  const ui = modeInfo(game.mode);
  const mine = game.seats.some((s) => s.user?.id === me.id);
  const teams = [...new Set(game.seats.map((s) => s.team))];
  const names = teams
    .map((team) =>
      game.seats
        .filter((s) => s.team === team && s.user)
        .map((s) => (s.user!.id === me.id ? 'you' : s.user!.name))
        .join(' + '),
    )
    .filter(Boolean)
    .join(' vs ');

  return (
    <motion.div
      layout
      initial={{ y: 8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      style={tintStyle(ui.tint)}
      className="flex min-w-0 items-center gap-3"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-bold">{names}</span>
        <span className="truncate text-xs font-bold text-muted-foreground">
          {ui.label} · <span className="text-(--tint)">{describeSetup(game)}</span>
        </span>
      </span>
      <Button asChild size="sm" variant={mine ? 'primary' : 'secondary'}>
        <Link to="/s/$id" params={{ id: game.id }}>
          {mine ? 'Back in' : 'Watch'}
        </Link>
      </Button>
    </motion.div>
  );
}
