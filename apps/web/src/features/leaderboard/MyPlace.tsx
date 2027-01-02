import { msg } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { RATING_TIERS } from '@rok/rules';
import { BOARD_MIN_OPPONENTS, type RatingBoardEntry } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { SearchIcon, ShieldIcon } from 'lucide-react';
import { useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { nextTier, ratingText, TIER_LOOK } from '../rating/ratingText';
import { TierBadge } from '../rating/TierBadge';

/** Your place on the board: rank, tier and the way to the next one, or what's still missing for a place. */
export function MyPlace({ me, everyone }: { me: RatingBoardEntry | null; everyone: boolean }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const { data: prefs } = useQuery(trpc.hub.prefs.queryOptions());
  const next = me && !me.provisional ? nextTier(me.rating) : null;
  const needed = everyone && me ? Math.max(0, BOARD_MIN_OPPONENTS - me.opponents) : 0;
  const nextName = next ? t(TIER_LOOK[next.tier].name) : '';
  const from = next?.from ?? 0;
  const met = me?.opponents ?? 0;
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        <Trans>Your place</Trans>
        <InfoHint title={msg`Places and tiers`}>
          <p>
            <Trans>
              A place takes a settled rating (no "?") and, on the Everyone board, games against {BOARD_MIN_OPPONENTS} different people. Many
              games against the same person in one day count less and less.
            </Trans>
          </p>
          <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
            {RATING_TIERS.map((tier) => (
              <li key={tier.id} className="flex items-center gap-1.5 font-bold">
                <ShieldIcon aria-hidden className="size-4 shrink-0 fill-current/30" style={{ color: TIER_LOOK[tier.id].color }} />
                <span className="flex-1">{t(TIER_LOOK[tier.id].name)}</span>
                <span className="tabular-nums">{tier.from}+</span>
              </li>
            ))}
          </ul>
        </InfoHint>
      </h2>
      {me ? (
        <>
          <div className="flex items-center gap-3">
            <span className="font-display text-4xl leading-none tabular-nums">{ratingText(me)}</span>
            <span className="flex flex-col gap-0.5">
              <TierBadge rating={me} />
              {me.rank !== null && <span className="text-sm font-extrabold tabular-nums">#{me.rank}</span>}
            </span>
          </div>
          {next && (
            <span className="flex flex-col gap-1">
              <Meter value={next.progress * 100} size="sm" label={t`On the way to ${nextName}`} />
              <span className="text-xs font-bold text-muted-foreground">
                <Trans>
                  {nextName} at {from}
                </Trans>
              </span>
            </span>
          )}
          {prefs?.hideFromBoard ? (
            <p className="text-xs font-bold text-muted-foreground">
              <Trans>You're hidden from the board. Settings shows you again.</Trans>
            </p>
          ) : (
            me.rank === null && (
              <p className="text-xs font-bold text-muted-foreground">
                {me.provisional ? (
                  <Trans>Your rating is still settling. A few more games give you a place.</Trans>
                ) : needed === 0 ? (
                  // Settled, shown and with enough opponents: only a suspension takes the place away.
                  <Trans>Suspended players have no place on the Everyone board.</Trans>
                ) : (
                  <Plural
                    value={needed}
                    one={`Play # more person you haven't played for a place (${met} of ${BOARD_MIN_OPPONENTS}).`}
                    other={`Play # more people you haven't played for a place (${met} of ${BOARD_MIN_OPPONENTS}).`}
                  />
                )}
              </p>
            )
          )}
        </>
      ) : (
        <p className="text-sm font-semibold text-muted-foreground">
          <Trans>No rated game at this speed yet.</Trans>
        </p>
      )}
      <Button asChild size="sm">
        <Link to="/play">
          <SearchIcon /> <Trans>Find an opponent</Trans>
        </Link>
      </Button>
    </Panel>
  );
}
