import type { SessionSummary } from '@chessdc/shared';
import { Link } from '@tanstack/react-router';
import { EyeIcon, PlayIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { SectionHeader } from '@/ui/kit/SectionHeader';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { describeSetup, modeInfo } from '../modes/registry';

/** Games being played in this room: watch them, or jump back into yours. */
export function LiveGames({ games }: { games: SessionSummary[] }) {
  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        title="Live now"
        illustration="fire"
        action={
          <InfoHint title="Watching" side="left">
            Games being played in this room right now. Tap Watch to follow one live. You can see every move but you can't play in it.
          </InfoHint>
        }
      />
      {games.length === 0 ? (
        <EmptyState illustration="sleeping" title="All quiet" description="Games played here show up to watch." className="py-6" />
      ) : (
        games.map((g) => <LiveGameCard key={g.id} game={g} />)
      )}
    </section>
  );
}

function LiveGameCard({ game }: { game: SessionSummary }) {
  const me = useUser();
  const ui = modeInfo(game.mode);
  const mine = game.seats.some((s) => s.user?.id === me.id);
  const teams = [...new Set(game.seats.map((s) => s.team))];

  return (
    <motion.div
      layout
      initial={{ y: 10, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      style={tintStyle(ui.tint)}
      className="flex items-center gap-3 rounded-3xl bg-card p-3 shadow-soft"
    >
      <Illustration name={ui.illustration} className="size-10 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {teams.map((team, i) => (
            <span key={team} className="flex items-center gap-1.5">
              {i > 0 && <span className="font-display text-sm font-semibold text-muted-foreground">vs</span>}
              {game.seats
                .filter((s) => s.team === team && s.user)
                .map((s) => (
                  <span key={s.id} className="flex items-center gap-1">
                    <UserAvatar user={s.user!} size="sm" />
                    <span className="max-w-24 truncate font-semibold">{s.user!.name}</span>
                  </span>
                ))}
            </span>
          ))}
        </div>
        <span className="text-sm font-semibold text-muted-foreground">
          {ui.label} · <span className="text-(--tint)">{describeSetup(game)}</span>
        </span>
      </div>
      <Button asChild size="sm" variant={mine ? 'primary' : 'secondary'}>
        <Link to="/s/$id" params={{ id: game.id }}>
          {mine ? <PlayIcon /> : <EyeIcon />} {mine ? 'Back in' : 'Watch'}
        </Link>
      </Button>
    </motion.div>
  );
}
