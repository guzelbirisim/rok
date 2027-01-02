import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { MatchTime, RatingPool, RatingValue, SearchView, StartLevel } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellIcon, CpuIcon, SearchIcon, XIcon } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { CATEGORY_LABEL } from '../modes/shared/timeControl';
import { ratingText } from '../rating/ratingText';
import { useHub, useServerNow } from './HubProvider';
import { OnlineCount } from './PlayTabs';
import { ReminderBell, useReminder } from './ReminderBell';
import { COMPUTER_AFTER_MS, SEARCH_TIMES, searchRange, waitText } from './search';
import { useSearchActions, useSearchPick } from './useSearch';

/** Find an opponent: pick clocks, tap once, and Rok looks for someone your level in every server and on the website. */
export function FindOpponent() {
  const { hub } = useHub();
  const { i18n } = useLingui();
  if (hub?.search)
    return (
      <Frame>
        <Searching search={hub.search} />
      </Frame>
    );
  if (hub?.suspension) {
    const { until } = hub.suspension;
    const when = until === null ? '' : i18n.date(new Date(until), { dateStyle: 'medium', timeStyle: 'short' });
    return (
      <Frame>
        <Note>
          {until === null ? (
            <Trans>Your account is suspended from games with strangers. You can still play friends in a room.</Trans>
          ) : (
            <Trans>Your account is suspended from games with strangers until {when}. You can still play friends in a room.</Trans>
          )}
        </Note>
      </Frame>
    );
  }
  if (hub && !hub.matchmakingOn)
    return (
      <Frame>
        <Note>
          <Trans>Closed for a little while. Play a friend or a bot meanwhile.</Trans>
        </Note>
      </Frame>
    );
  return (
    <Frame>
      <Idle pausedUntil={hub?.searchPausedUntil ?? null} ready={hub !== null} />
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <Panel glow="primary" className="flex h-full min-w-0 flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-primary">
        <Trans>Find an opponent</Trans>
        <InfoHint title={msg`Find an opponent`}>
          <p>
            <Trans>
              A rated Classic game against someone your level, from any Discord server or the website. Only your Everyone rating changes.
            </Trans>
          </p>
          <p className="mt-2">
            <Trans>We start with ratings close to yours and look further the longer it takes. You both tap Ready before it starts.</Trans>
          </p>
          <p className="mt-2">
            <Trans>Tap the bell to get a Discord message when someone near your rating is looking for a game, at most 3 a day.</Trans>
          </p>
        </InfoHint>
        <span className="ml-auto flex items-center gap-2">
          <OnlineCount className="sm:hidden" />
          <ReminderBell kind="opponent" />
        </span>
      </h2>
      {children}
    </Panel>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <Illustration name="sleeping" className="size-10 shrink-0" />
      <p className="text-sm font-semibold text-muted-foreground">{children}</p>
    </div>
  );
}

/** Your Everyone ratings by speed, for the clock buttons and the range being searched. */
function useMyRatings(): (pool: RatingPool | undefined) => RatingValue | null {
  const trpc = useTRPC();
  const me = useUser();
  const { data } = useQuery(trpc.rating.player.queryOptions({ userId: me.id, scope: 'global' }));
  return (pool) => data?.find((r) => r.pool === pool) ?? null;
}

function Idle({ pausedUntil, ready }: { pausedUntil: number | null; ready: boolean }) {
  const { t } = useLingui();
  const { times, setTimes } = useSearchPick();
  const { search, pending } = useSearchActions();
  const ratingOf = useMyRatings();
  const now = useServerNow();
  const wait = pausedUntil === null ? 0 : pausedUntil - now;
  const pause = waitText(wait + 999);
  return (
    <>
      <ToggleGroup
        type="multiple"
        value={times}
        // At least one clock stays on.
        onValueChange={(v) => v.length > 0 && setTimes(v as MatchTime[])}
        aria-label={t`Clocks you're happy with`}
        className="my-auto grid grid-cols-3 gap-2"
      >
        {SEARCH_TIMES.map(({ id, pool }) => {
          const rating = ratingOf(pool);
          return (
            <ToggleGroupItem key={id} value={id} className="h-auto min-h-18 min-w-0 flex-col gap-0.5 px-1 py-1.5">
              <span className="font-display text-xl leading-tight font-normal tabular-nums">{id}</span>
              <span className="text-[11px] leading-tight opacity-80">
                {t(CATEGORY_LABEL[pool])}
                {rating && <span className="tabular-nums"> {ratingText(rating)}</span>}
              </span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      <LevelPick />
      <Button
        size="lg"
        className="mt-auto"
        disabled={!ready || pending || wait > 0}
        onClick={() => {
          playSound('click');
          search(times);
        }}
      >
        <SearchIcon /> {wait > 0 ? <Trans>Again in {pause}</Trans> : <Trans>Find an opponent</Trans>}
      </Button>
      <p className="text-center text-xs font-semibold text-muted-foreground">
        {wait > 0 ? (
          <Trans>You missed a few games in a row, so the search takes a short break.</Trans>
        ) : (
          <Trans>Pick as many clocks as you like. More clocks, faster game.</Trans>
        )}
      </p>
    </>
  );
}

const LEVELS: readonly { id: StartLevel; label: MessageDescriptor; text: MessageDescriptor }[] = [
  { id: 'new', label: msg({ message: 'New', context: 'chess level' }), text: msg`I just learned the moves` },
  { id: 'casual', label: msg({ message: 'Casual', context: 'chess level' }), text: msg`I play now and then` },
  { id: 'club', label: msg({ message: 'Good', context: 'chess level' }), text: msg`I know tactics and openings` },
  { id: 'strong', label: msg({ message: 'Strong', context: 'chess level' }), text: msg`I play in a club or online a lot` },
];

/** Before the first rated game: how well you play, so early opponents are about right. Gone once you have a rating. */
export function LevelPick() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: prefs } = useQuery(trpc.hub.prefs.queryOptions());
  const set = useMutation(
    trpc.hub.setPrefs.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.hub.prefs.queryKey() }),
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );
  if (!prefs?.canPickLevel) return null;
  const level = set.isPending ? (set.variables.startLevel ?? null) : prefs.startLevel;
  const picked = LEVELS.find((l) => l.id === level);
  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-1.5 text-sm font-extrabold">
        <Trans>How well do you play?</Trans>
        <InfoHint title={msg`Where your rating starts`}>
          <Trans>
            A rating is a number for how strong you are. We start yours near the level you pick, and your first games move it to where it
            belongs. You can change this until your first rated game.
          </Trans>
        </InfoHint>
      </span>
      <ToggleGroup
        type="single"
        value={level ?? ''}
        onValueChange={(v) => v && set.mutate({ startLevel: v as StartLevel })}
        aria-label={t`How well do you play?`}
        className="grid grid-cols-4 gap-1.5"
      >
        {LEVELS.map((l) => (
          <ToggleGroupItem key={l.id} value={l.id} title={t(l.text)} className="min-h-9 min-w-0 px-1 py-1 text-xs">
            {t(l.label)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <span className="text-xs font-semibold text-muted-foreground">
        {picked ? t(picked.text) : <Trans>Not sure? Skip this and we start you at 800.</Trans>}
      </span>
    </div>
  );
}

function Searching({ search }: { search: SearchView }) {
  const { i18n } = useLingui();
  const now = useServerNow();
  const { stop, pending } = useSearchActions();
  const ratingOf = useMyRatings();
  const waited = now - search.since;
  const pools = [...new Set(SEARCH_TIMES.filter((s) => search.times.includes(s.id)).map((s) => s.pool))];
  // With two speeds on there are two ranges; the line shows the one clock's, or stays general.
  const range = pools.length === 1 ? searchRange(search, ratingOf(pools[0])) : null;
  const clocks = new Intl.ListFormat(i18n.locale, { type: 'disjunction' }).format(search.times);
  const low = range?.low ?? 0;
  const high = range?.high ?? 0;

  return (
    <>
      <div className="flex items-center gap-4">
        <span aria-hidden className="relative grid size-16 shrink-0 place-items-center">
          <span className="absolute inset-0 rounded-full border-3 border-primary/40 motion-safe:animate-pulse" />
          <span className="absolute inset-2.5 rounded-full border-3 border-primary/70 motion-safe:animate-pulse [animation-delay:300ms]" />
          <Illustration name="crossedSwords" className="size-8 motion-safe:animate-wiggle" />
        </span>
        <div className="flex min-w-0 flex-col">
          <span role="timer" className="font-display text-3xl leading-none tabular-nums">
            {waitText(waited)}
          </span>
          <span className="text-sm font-bold">
            <Trans>Looking for a {clocks} game</Trans>
          </span>
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">
            {search.range === null ? (
              <Trans>Anyone will do now</Trans>
            ) : range ? (
              <Trans>
                Ratings {low} to {high}
              </Trans>
            ) : (
              <Trans>Ratings close to yours</Trans>
            )}
          </span>
        </div>
      </div>
      {waited >= COMPUTER_AFTER_MS ? (
        <QuietNote />
      ) : (
        <p className="text-sm font-semibold text-muted-foreground">
          <Trans>You can look around meanwhile. We'll call you when someone is found.</Trans>
        </p>
      )}
      <Button variant="secondary" className="mt-auto" disabled={pending} onClick={stop}>
        <XIcon /> <Trans>Stop looking</Trans>
      </Button>
    </>
  );
}

/** Nobody yet: a bot keeps you busy while the search goes on. */
function QuietNote() {
  const alerts = useReminder('opponent');
  useEffect(() => {
    playSound('click');
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] bg-muted p-3">
      <span className="min-w-40 flex-1 text-sm font-semibold">
        <Trans>It's quiet right now. Play a bot while we keep looking?</Trans>
      </span>
      <Button asChild size="sm" variant="accent">
        <HrefLink href="/computer">
          <CpuIcon /> <Trans>Play a bot</Trans>
        </HrefLink>
      </Button>
      {!alerts.on && (
        <Button
          size="sm"
          variant="secondary"
          className="h-auto min-h-9 max-w-full whitespace-normal py-1.5"
          disabled={alerts.pending}
          onClick={() => alerts.set(true)}
        >
          <BellIcon /> <Trans>Message me when someone is looking</Trans>
        </Button>
      )}
    </div>
  );
}
