import type { PairingView, TournamentView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeftIcon,
  DoorOpenIcon,
  EyeIcon,
  LogInIcon,
  LogOutIcon,
  PauseIcon,
  PlayIcon,
  RocketIcon,
  SkipForwardIcon,
  TimerIcon,
  UsersIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { IllustrationName } from '@/assets/illustrations';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit';
import { Celebration } from '@/ui/kit/Celebration';
import { Chip } from '@/ui/kit/Chip';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { EmptyState } from '@/ui/kit/EmptyState';
import { Illustration } from '@/ui/kit/Illustration';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Skeleton } from '@/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/tabs';
import { useNow } from '../daily/useNow';
import { describeTimeControl } from '../modes/shared/timeControl';
import { TournamentWatch } from '../watch/TournamentWatch';
import { Crosstable } from './Crosstable';
import { FormatHowTo } from './FormatHowTo';
import { FORMAT_LABEL, formatCountdown, pointsLabel, STATUS_LABEL, scoreFor } from './format';
import { HINTS } from './howTo';
import { Podium } from './Podium';
import { Standings } from './Standings';
import { useFollowPairings } from './TournamentFollower';
import { useTournamentFeed } from './useTournamentFeed';
import { type TournamentRoom, useTournamentRoom } from './webRoom';

/** /tournaments/$id: live standings, your game, and the controls that fit your role. */
export function TournamentPage({ id }: { id: string }) {
  const { view, skew, error } = useTournamentFeed(id);
  const compact = useIsCompact();
  useFollowPairings(view, null);
  const room = useTournamentRoom(view?.communityId);
  const [celebrate, dismissCelebration] = useFinishMoment(view);

  if (!view) {
    if (error) {
      return (
        <EmptyState
          illustration="ghost"
          title="Tournament not found"
          description={error}
          action={
            <Button asChild>
              <Link to="/tournaments">
                <ArrowLeftIcon /> All tournaments
              </Link>
            </Button>
          }
        />
      );
    }
    return compact ? <Skeleton className="m-3 h-[calc(100%-1.5rem)] rounded-3xl" /> : <PageSkeleton />;
  }
  if (compact) return <TournamentCompact view={view} skew={skew} />;

  const finished = view.status === 'finished';
  return (
    <div className="flex flex-col gap-4 pt-1">
      <Header view={view} />
      {finished && view.standings.length > 0 && <Podium rows={view.standings} />}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,21rem)]">
        <Tabs defaultValue="standings" className="min-w-0">
          <TabsList>
            <TabsTrigger value="standings">Standings</TabsTrigger>
            <TabsTrigger value="watch">
              <EyeIcon /> Watch
            </TabsTrigger>
          </TabsList>
          <TabsContent value="watch">
            <TournamentWatch tournamentId={view.id} inRoom={room.ready} />
          </TabsContent>
          <TabsContent value="standings" className="flex min-w-0 flex-col gap-3">
            <Panel className="flex flex-col gap-1 p-3 sm:p-4">
              <div className="flex items-center gap-2 px-1 pb-1">
                <h2 className="arcade-label text-sm text-accent">Standings</h2>
                <InfoHint label="How points work">{view.format === 'arena' ? HINTS.arenaPoints : HINTS.roundRobinPoints}</InfoHint>
              </div>
              {view.standings.length === 0 ? (
                <EmptyState illustration="sleeping" title="Nobody yet" description="Be the first to join!" className="py-6" />
              ) : (
                <Standings rows={view.standings} format={view.format} />
              )}
            </Panel>
            <p className="text-xs font-bold text-muted-foreground">
              {view.format === 'arena'
                ? 'Win 2 · draw 1 · on fire after two wins in a row, then wins score 4'
                : 'Win 1 · draw ½ · SB breaks ties'}
            </p>
            {view.format === 'roundRobin' && view.standings.length > 0 && (
              <Panel className="flex flex-col gap-2 p-4">
                <div className="flex items-center gap-2">
                  <h2 className="arcade-label text-sm text-accent">Who beat who</h2>
                  <InfoHint label="How to read this table">{HINTS.crosstable}</InfoHint>
                </div>
                <Crosstable view={view} />
              </Panel>
            )}
          </TabsContent>
        </Tabs>
        {/* On phones the clock, your game and the buttons come first. */}
        <div className="order-first flex min-w-0 flex-col gap-4 lg:order-none">
          <TimePanel view={view} skew={skew} />
          {!finished && <YourGame view={view} />}
          <Actions view={view} room={room} />
          {room.elsewhere && <OtherRoom switchTo={room.elsewhere.switchTo} />}
          <RecentGames pairings={view.pairings} />
        </div>
      </div>
      <Celebration
        show={celebrate}
        title={view.standings[0] ? `${view.standings[0].user.name} wins!` : 'All done!'}
        subtitle={<YourPlace view={view} />}
        sound={false}
        onDismiss={dismissCelebration}
      />
    </div>
  );
}

/** True once, when the tournament ends while you're watching. */
function useFinishMoment(view: TournamentView | null): [boolean, () => void] {
  const [show, setShow] = useState(false);
  const before = useRef<TournamentView['status'] | null>(null);
  const status = view?.status ?? null;
  useEffect(() => {
    if (status === null) return;
    if (before.current !== null && before.current !== 'finished' && status === 'finished') {
      setShow(true);
      playSound('win');
      const t = window.setTimeout(() => setShow(false), 6000);
      before.current = status;
      return () => clearTimeout(t);
    }
    before.current = status;
  }, [status]);
  return [show, () => setShow(false)];
}

function YourPlace({ view }: { view: TournamentView }) {
  const me = useUser();
  const mine = view.standings.find((s) => s.user.id === me.id);
  if (!mine) return 'Thanks for watching!';
  if (mine.rank === 1) return 'And that is you. Champion!';
  return `You finished #${mine.rank} with ${pointsLabel(mine.points)}.`;
}

function Header({ view }: { view: TournamentView }) {
  const players = view.standings.filter((s) => !s.withdrawn).length;
  const live = view.status === 'running' || view.status === 'finishing';
  return (
    <header className="flex items-end gap-3">
      <Button asChild variant="quiet" size="icon-sm" aria-label="All tournaments" className="mb-1 shrink-0">
        <Link to="/tournaments">
          <ArrowLeftIcon />
        </Link>
      </Button>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="arcade-label flex flex-wrap items-center gap-x-1.5 text-sm text-accent">
          <span>{FORMAT_LABEL[view.format]}</span>·<span className="tabular-nums">{describeTimeControl(view.timeControl)}</span>·
          <span>{live ? 'Live' : STATUS_LABEL[view.status]}</span>·
          <span className="inline-flex items-center gap-1">
            <UsersIcon className="size-3.5" /> {players}
          </span>
        </span>
        <h1 className="arcade-title text-2xl break-words sm:text-4xl">{view.name}</h1>
      </div>
      <span className="mb-1 shrink-0">
        <FormatHowTo format={view.format} size="sm" firstTime />
      </span>
    </header>
  );
}

/** The tab sits in another room, so joining here would be refused. */
function OtherRoom({ switchTo }: { switchTo: (() => void) | null }) {
  return (
    <Panel className="flex flex-wrap items-center gap-3 px-4 py-3">
      <Illustration name="key" className="size-9 shrink-0" />
      <span className="flex-1 text-sm font-semibold text-muted-foreground">
        {switchTo ? 'This tournament lives in another room.' : 'This tournament belongs to another server or chat. Open Rok there to play.'}
      </span>
      {switchTo && (
        <Button size="sm" variant="accent" onClick={switchTo}>
          <DoorOpenIcon /> Go to its room
        </Button>
      )}
    </Panel>
  );
}

/** Time left with a progress bar, a start countdown, or the round. */
function TimePanel({ view, skew }: { view: TournamentView; skew: number }) {
  const now = useNow(500) + skew;
  let label = 'Status';
  let big: string = STATUS_LABEL[view.status];
  let progress: number | null = null;
  // Countdowns get the big digits; words stay smaller so they fit.
  let countdown = false;
  if (view.format === 'arena' && view.status === 'running' && view.endsAt && view.startedAt) {
    label = 'Time left';
    big = formatCountdown(view.endsAt - now);
    countdown = true;
    progress = ((now - view.startedAt) / (view.endsAt - view.startedAt)) * 100;
  } else if (view.status === 'waiting') {
    label = view.startsAt ? 'Starts in' : 'Waiting for the host';
    big = view.startsAt ? formatCountdown(view.startsAt - now) : 'Soon';
    countdown = view.startsAt !== null;
  } else if (view.format === 'roundRobin' && view.status === 'running') {
    label = 'Round';
    big = `${view.round} of ${view.totalRounds}`;
    progress = ((view.round - 1) / view.totalRounds) * 100;
  } else if (view.status === 'finishing') {
    label = 'Time is up';
    big = 'Last games';
  }
  return (
    <Panel className="flex flex-col items-center gap-2 px-4 py-3 text-center">
      <span className="arcade-label text-xs text-accent">{label}</span>
      <span role="timer" className={cn('font-display leading-none tabular-nums', countdown ? 'text-5xl' : 'text-3xl')}>
        {big}
      </span>
      {progress !== null && <Meter value={Math.min(100, Math.max(0, progress))} label="How far along" size="sm" />}
    </Panel>
  );
}

/** Join, pause, leave, start, next round: whatever fits the viewer right now. */
function Actions({ view, room }: { view: TournamentView; room: TournamentRoom }) {
  const trpc = useTRPC();
  const me = useUser();
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const join = useMutation(trpc.tournaments.join.mutationOptions({ onError, onSuccess: () => toast.success("You're in!") }));
  const pause = useMutation(trpc.tournaments.pause.mutationOptions({ onError }));
  const withdraw = useMutation(trpc.tournaments.withdraw.mutationOptions({ onError }));
  const start = useMutation(trpc.tournaments.start.mutationOptions({ onError, onSuccess: () => playSound('notify') }));
  const next = useMutation(trpc.tournaments.forceNextRound.mutationOptions({ onError }));

  const you = view.you;
  const host = view.host.id === me.id;
  const over = view.status === 'finished';
  const arena = view.format === 'arena';
  const open = view.status === 'waiting' || view.status === 'running';
  const playing = view.standings.some((s) => s.user.id === me.id && !s.withdrawn);

  return (
    // Action buttons share the row; the "?" (it has an aria-label) stays its own size.
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-3 [&>button:not([aria-label])]:flex-1">
      {host && view.status === 'waiting' && (
        <Button disabled={start.isPending} onClick={() => start.mutate({ id: view.id })}>
          <RocketIcon /> Start now
        </Button>
      )}
      {arena && open && !you?.joined && (
        <Button variant="accent" disabled={join.isPending || !room.ready} onClick={() => join.mutate({ id: view.id })}>
          <LogInIcon /> {you?.withdrawn ? 'Join again' : 'Join'}
        </Button>
      )}
      {arena && you?.joined && open && (
        <Button variant="secondary" disabled={pause.isPending} onClick={() => pause.mutate({ id: view.id, paused: !you.paused })}>
          {you.paused ? <PlayIcon /> : <PauseIcon />} {you.paused ? 'Resume' : 'Pause'}
        </Button>
      )}
      {host && !arena && view.status === 'running' && (
        <ConfirmButton
          variant="warning"
          title="Start the next round?"
          description="Unfinished games end now. Whoever doesn't have their game open loses it; if both are there it's a draw."
          illustration="hourglass"
          confirmLabel="Next round"
          confirmVariant="warning"
          disabled={next.isPending}
          onConfirm={() => next.mutate({ id: view.id })}
        >
          <SkipForwardIcon /> Next round
        </ConfirmButton>
      )}
      {playing && !over && (
        <ConfirmButton
          variant="secondary"
          className="text-warning"
          title="Leave the tournament?"
          description={
            arena
              ? 'You keep your points and can join again later. A game in progress still counts.'
              : view.status === 'waiting'
                ? "You'll be taken off the list."
                : 'Your game now and every game left count as losses.'
          }
          illustration="wavingHand"
          confirmLabel="Leave"
          disabled={withdraw.isPending}
          onConfirm={() => withdraw.mutate({ id: view.id })}
        >
          <LogOutIcon /> Leave
        </ConfirmButton>
      )}
      {arena && playing && !over && <InfoHint label="Pause or leave?">{HINTS.pauseLeave}</InfoHint>}
    </div>
  );
}

/** The big "your game" card: play now, waiting for a pairing, or who's next. */
function YourGame({ view }: { view: TournamentView }) {
  const you = view.you;
  if (!you || (!you.joined && !you.sessionId)) return null;

  let art: IllustrationName = 'hourglass';
  let title: string;
  let detail: ReactNode = null;
  let action: ReactNode = null;
  if (you.sessionId) {
    art = 'crossedSwords';
    title = 'Your game is on!';
    action = (
      <Button asChild size="lg" className="w-full animate-wiggle">
        <Link to="/s/$id" params={{ id: you.sessionId }}>
          <PlayIcon /> Play
        </Link>
      </Button>
    );
  } else if (view.status === 'waiting') {
    art = 'sparkles';
    title = "You're in!";
    detail = view.startsAt ? 'Games start by themselves when the timer runs out.' : 'Waiting for the host to start.';
  } else if (view.format === 'arena' && you.paused) {
    art = 'sleeping';
    title = 'Paused';
    detail = 'Resume when you want your next game.';
  } else if (view.format === 'arena' && view.status === 'running') {
    title = 'Finding your next opponent';
    detail = 'Stay here, your game opens by itself.';
  } else if (you.next) {
    art = you.next.opponent ? 'raisedHand' : 'sleeping';
    title = you.next.opponent ? `Round ${you.next.round}: ${you.next.opponent.name}` : `Round ${you.next.round}: a bye`;
    detail = you.next.opponent ? (
      <span className="flex items-center gap-2">
        <UserAvatar user={you.next.opponent} size="xs" /> You play {you.next.color}. Starts when this round is done.
      </span>
    ) : (
      'You sit that round out.'
    );
  } else {
    title = 'All your games are done';
    detail = 'Waiting for the others to finish.';
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div key={title} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}>
        <Panel glow="primary" className="flex flex-col gap-3 p-4">
          <span className="arcade-label text-xs text-primary">{you.sessionId ? 'Your game' : 'Next game'}</span>
          <div className="flex items-center gap-3">
            <Illustration name={art} className={cn('size-12 shrink-0', !you.sessionId && art === 'hourglass' && 'animate-wiggle')} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="font-display text-lg leading-tight uppercase">{title}</h2>
              {detail && <span className="text-xs font-bold text-muted-foreground">{detail}</span>}
            </div>
          </div>
          {action}
        </Panel>
      </motion.div>
    </AnimatePresence>
  );
}

const RESULT_TEXT: Record<string, string> = { '1': '1-0', '0': '0-1', '½': '½-½' };

/** Latest games first; live ones can be watched. */
function RecentGames({ pairings }: { pairings: PairingView[] }) {
  const games = pairings.filter((p) => p.black !== null && p.result !== 'aborted').slice(0, 10);
  return (
    <Panel className="flex flex-col gap-2 p-4">
      <h2 className="arcade-label text-sm text-accent">Games</h2>
      {games.length === 0 ? (
        <EmptyState illustration="sleeping" title="No games yet" description="They show up here as they start." className="py-4" />
      ) : (
        <ul className="flex flex-col gap-1.5">
          {games.map((g) => {
            const score = scoreFor(g.result, true);
            const live = g.result === null && g.sessionId;
            return (
              <li key={g.id} className="flex items-center gap-2 rounded-[12px] bg-muted px-2.5 py-1.5">
                <PlayerName user={g.white} won={score === '1'} />
                <span className="min-w-12 text-center font-display text-sm font-semibold tabular-nums">
                  {live ? <Chip tint="pink">Live</Chip> : g.result === 'doubleForfeit' ? '0-0' : ((score && RESULT_TEXT[score]) ?? '')}
                  {g.forfeit && <sup className="text-[9px] text-muted-foreground">F</sup>}
                </span>
                <PlayerName user={g.black ?? g.white} won={score === '0' && g.result !== 'doubleForfeit'} />
                {g.sessionId && (
                  <Button asChild variant="ghost" size="icon-sm" aria-label="Watch">
                    <Link to="/s/$id" params={{ id: g.sessionId }}>
                      <EyeIcon />
                    </Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function PlayerName({ user, won }: { user: PairingView['white']; won: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      <UserAvatar user={user} size="xs" />
      <span className={cn('truncate text-sm font-semibold', won ? 'text-foreground' : 'text-muted-foreground')}>{user.name}</span>
    </span>
  );
}

/** Picture-in-picture: your rank, your points and the clock. */
function TournamentCompact({ view, skew }: { view: TournamentView; skew: number }) {
  const me = useUser();
  const now = useNow(1000) + skew;
  const mine = view.standings.find((s) => s.user.id === me.id);
  const clock =
    view.format === 'arena' && view.status === 'running' && view.endsAt
      ? `${formatCountdown(view.endsAt - now)} left`
      : view.format === 'roundRobin' && view.status === 'running'
        ? `Round ${view.round}/${view.totalRounds}`
        : STATUS_LABEL[view.status];
  return (
    <div className="flex h-full items-center gap-4 p-4" style={tintStyle('tournament')}>
      <Illustration name={view.status === 'finished' && mine?.rank === 1 ? 'crown' : 'trophy'} className="size-16 shrink-0" float />
      <div className="flex min-w-0 flex-col gap-1">
        <span className="truncate text-sm font-semibold text-muted-foreground">{view.name}</span>
        {mine ? (
          <span className="flex items-baseline gap-2 font-display font-semibold">
            <span className="text-4xl leading-none">#{mine.rank}</span>
            <span className="text-xl text-muted-foreground tabular-nums">{pointsLabel(mine.points)}</span>
            {mine.onFire && <Illustration name="fire" className="size-6 self-center" />}
          </span>
        ) : (
          <span className="font-display text-2xl font-semibold">{view.standings[0]?.user.name ?? 'No one yet'} leads</span>
        )}
        <span className="flex items-center gap-1.5 font-display text-lg font-semibold text-(--tint) tabular-nums">
          <TimerIcon className="size-4" /> {clock}
        </span>
        {view.you?.sessionId && <span className="text-sm font-semibold text-candy-green">Your game is on!</span>}
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-5 pt-2">
      <Skeleton className="h-16" />
      <Skeleton className="h-24" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}
