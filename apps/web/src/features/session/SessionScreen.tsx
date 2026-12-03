import type { ModeCommand, SessionView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, EyeIcon, HourglassIcon, LogOutIcon, SparklesIcon, WifiOffIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HowToPlayButton, TipBanner, useTipVisible } from '@/ui/kit/HelpSheet';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { tintStyle } from '@/ui/kit/tints';
import { useFirstTime } from '@/ui/kit/useFirstTime';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { withModeUi } from '../modes/registry';
import type { GameViewProps, ModeUi } from '../modes/types';
import { TournamentFollower } from '../tournaments/TournamentFollower';
import { MoveStrip } from './MoveStrip';
import { useAutoOpenSession } from './openSession';
import { bannerFor, type SessionBanner, viewerTeams } from './outcome';
import { ResultPanel } from './ResultPanel';
import { defaultTeamTint, Seat, type SeatContextValue, SeatProvider } from './Seat';
import { useLowTimeWarning, useRichPresence } from './sessionHooks';
import { defaultTeamLabel } from './teams';
import { type SessionFeed, useSessionFeed } from './useSessionFeed';
import { WaitingRoom } from './WaitingRoom';

type GameFrameSlots = GameViewProps<'standard'>['frame'];

/** /s/$id: any live session, for players and spectators. */
export function SessionScreen({ id }: { id: string }) {
  const feed = useSessionFeed(id);
  const compact = useIsCompact();
  const navigate = useNavigate();
  const closedTable = feed.view?.status === 'waiting';

  // The server doesn't know this session (a stale link, a table that closed, a wiped dev database):
  // say so once and swap this history entry for the lobby, so Back or a reload can't land here again.
  useEffect(() => {
    if (!feed.notFound) return;
    toast(closedTable ? 'That table closed' : "That game isn't around anymore", { id: `gone-${id}` });
    void navigate({ to: '/play', replace: true });
  }, [feed.notFound, closedTable, id, navigate]);

  if (feed.notFound || (feed.error && !feed.view)) {
    return (
      <EmptyState
        illustration="ghost"
        title={feed.notFound ? 'Game not found' : "Couldn't load this game"}
        description={feed.notFound ? 'Taking you to the lobby.' : (feed.error ?? undefined)}
        action={
          <Button asChild>
            <Link to="/play">To the lobby</Link>
          </Button>
        }
        className="mt-10"
      />
    );
  }
  if (!feed.view) return compact ? <div className="grid h-dvh place-items-center">Loading…</div> : <SessionSkeleton />;
  return <LoadedSession feed={feed} view={feed.view} compact={compact} />;
}

function SessionSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3 pt-2">
      <Skeleton className="h-12" />
      <Skeleton className="h-16" />
      <Skeleton className="aspect-square" />
      <Skeleton className="h-16" />
    </div>
  );
}

/** Everything the screen needs from the session's mode, with the mode's types resolved. */
interface ModeBits {
  label: string;
  describe: string;
  ui: Pick<ModeUi<'standard'>, 'illustration' | 'tint' | 'ownsSeats' | 'howTo'>;
  active: string[];
  minPlayers: number;
  seatColor: SeatContextValue['seatColor'];
  teamTint: SeatContextValue['teamTint'];
  groupSeatsByTeam: boolean;
  teamLabel: (team: string) => string;
  renderGame: (send: (command: ModeCommand) => Promise<boolean>, reserve: number, frame: GameFrameSlots) => ReactNode;
  renderCompact: () => ReactNode;
}

function modeBits(view: SessionView): ModeBits {
  return withModeUi(view, (ui, session) => {
    const game = session.game;
    const running = Object.entries(session.clocks ?? {})
      .filter(([, c]) => c.running)
      .map(([clock]) => clock);
    const active =
      game && ui.activeSeats ? ui.activeSeats(session, game) : session.seats.filter((s) => running.includes(s.clock)).map((s) => s.id);
    return {
      label: ui.label,
      describe: ui.describeConfig(session.config),
      ui: { illustration: ui.illustration, tint: ui.tint, ownsSeats: ui.ownsSeats, howTo: ui.howTo },
      active,
      minPlayers: ui.minPlayers?.(session.config) ?? session.seats.length,
      seatColor: ui.seatColor,
      teamTint: ui.teamTint ?? defaultTeamTint(session),
      groupSeatsByTeam: ui.groupSeatsByTeam ?? false,
      teamLabel: ui.teamLabel ?? defaultTeamLabel,
      // Mode views load on first use; the skeleton holds the board's place meanwhile.
      renderGame: (send, reserve, frame) =>
        game ? (
          <Suspense fallback={<Skeleton className="board-fit mx-auto aspect-square" />}>
            <ui.GameView session={session} game={game} send={send} Seat={Seat} reserve={reserve} frame={frame} />
          </Suspense>
        ) : null,
      renderCompact: () =>
        game ? (
          <Suspense fallback={<Skeleton className="h-full" />}>
            <ui.CompactView session={session} game={game} Seat={Seat} />
          </Suspense>
        ) : null,
    };
  });
}

function LoadedSession({ feed, view, compact }: { feed: SessionFeed; view: SessionView; compact: boolean }) {
  const trpc = useTRPC();
  const navigate = useNavigate();
  // Seats beside the board on wide screens and on short landscape ones (Discord's focused view), where
  // stacking them above and below would leave only a tiny board.
  const wide = useMediaQuery('(min-width: 1024px), (min-width: 640px) and (min-aspect-ratio: 5/4)');
  const rail = useMediaQuery('(min-width: 768px)');
  const roomyHeader = useMediaQuery('(min-width: 421px)');
  const bits = modeBits(view);
  const { accept } = feed;

  const command = useMutation(trpc.sessions.command.mutationOptions());
  const leave = useMutation(trpc.sessions.leave.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const send = useCallback(
    async (cmd: ModeCommand) => {
      try {
        accept(await command.mutateAsync({ id: view.id, rev: view.rev, command: cmd }));
        return true;
      } catch (err) {
        toast.error(errorMessage(err));
        return false;
      }
    },
    [command, accept, view.id, view.rev],
  );

  const justEnded = useJustEnded(view);
  const [dismissed, setDismissed] = useState(false);

  // Everyone agreed to a rematch: follow it.
  const next = view.rematch.nextSessionId;
  const autoOpen = useAutoOpenSession();
  useEffect(() => {
    if (next) void autoOpen(next);
  }, [next, autoOpen]);

  useLowTimeWarning(view, feed.receivedAt, feed.offset);
  useRichPresence(view, bits.label);

  const seatContext: SeatContextValue = {
    session: view,
    receivedAt: feed.receivedAt,
    offset: feed.offset,
    active: bits.active,
    seatColor: bits.seatColor,
    teamTint: bits.teamTint,
  };

  const playing = view.yourSeats.length > 0;
  const showHowToTip = useHowToTip(view.mode) && playing && view.status === 'active';
  const shellTop = useShellTop();
  const toLobby = () => void navigate({ to: '/play' });
  const leaveAndGo = () => {
    if (playing) leave.mutate({ id: view.id }, { onSettled: toLobby });
    else toLobby();
  };

  if (compact) {
    return (
      <SeatProvider value={seatContext}>
        <div className="h-dvh overflow-hidden" style={tintStyle(bits.ui.tint)}>
          {view.status === 'waiting' ? (
            <div className="flex h-full items-center justify-center gap-3">
              <Illustration name="hourglass" className="size-14" />
              <span className="font-display text-xl font-semibold">Waiting for players</span>
            </div>
          ) : (
            bits.renderCompact()
          )}
        </div>
      </SeatProvider>
    );
  }

  // Your team sits at the bottom; spectators see it from the first seat's side.
  const bottomTeams = playing ? viewerTeams(view) : new Set(view.seats.slice(0, 1).map((s) => s.team));
  const topSeats = view.seats.filter((s) => !bottomTeams.has(s.team));
  const bottomSeats = view.seats.filter((s) => bottomTeams.has(s.team));
  // For modes that size their boards themselves (`ownsSeats`): top bar (var(--shell-top)), page padding, header, gaps and
  // the shell's bottom space (var(--shell-bottom): 5rem on phones, 2.5rem from md).
  // Plus the first-game "How to play" tip while it shows.
  const reserve = shellTop + 8 + 52 + 16 + (rail ? 40 : 80) + (showHowToTip ? HOW_TO_TIP_HEIGHT : 0);
  const banner = bannerFor(view, bits.active, bits.minPlayers);

  const seatColumn = (seats: typeof topSeats) => (
    <div className="flex flex-col gap-2">
      {seats.map((s) => (
        <Seat key={s.id} seatId={s.id} />
      ))}
    </div>
  );

  // Modes without their own seat layout get the seats around the board, or beside it on wide screens.
  // Wide: seats beside the board with the move list between them. Narrow: seats above and below, and a
  // one-line move strip just under the board.
  const frame: GameFrameSlots = ({ board, controls, moves }) => (
    <GameFrame
      top={!wide && seatColumn(topSeats)}
      bottom={
        !wide && (
          <div className="flex flex-col gap-1.5">
            {moves && <MoveStrip {...moves} />}
            {seatColumn(bottomSeats)}
          </div>
        )
      }
      side={
        wide && (
          <div className="flex h-full min-h-0 flex-col justify-between gap-3 p-1">
            {seatColumn(topSeats)}
            {moves && <MoveList {...moves} className="min-h-0 flex-1 rounded-2xl bg-card shadow-soft" />}
            {seatColumn(bottomSeats)}
          </div>
        )
      }
      board={board}
      controls={controls}
    />
  );

  return (
    <SeatProvider value={seatContext}>
      <div className="flex flex-col gap-2" style={tintStyle(bits.ui.tint)}>
        <header className="flex h-[52px] items-center gap-2 max-[420px]:gap-1">
          <Tip label="Back to the lobby">
            <Button asChild variant="ghost" size="icon-sm" aria-label="Back to the lobby">
              <Link to="/play">
                <ArrowLeftIcon />
              </Link>
            </Button>
          </Tip>
          <span className="flex min-w-0 items-center gap-2 rounded-full bg-(--tint)/18 py-1 pr-3 pl-1 max-[420px]:shrink-0 max-[420px]:pr-1">
            <Illustration name={bits.ui.illustration} className="size-8 shrink-0" />
            <span className="truncate font-display font-semibold max-[420px]:hidden">{bits.label}</span>
            <span className="font-display text-sm font-semibold text-(--tint) max-[420px]:hidden">{bits.describe}</span>
          </span>
          <BannerPill banner={banner} />
          <BannerHint banner={banner} />
          <span className="ml-auto" />
          <HowToPlayButton
            title={`How to play ${bits.label}`}
            label={roomyHeader ? 'How to play' : 'Rules'}
            illustration={bits.ui.illustration}
            {...bits.ui.howTo}
            firstTimeKey={view.status === 'waiting' ? howToKey(view.mode) : undefined}
          />
          {view.status === 'active' && playing && (
            <Tip label="Leave the game (counts as giving up)">
              <ConfirmButton
                size="icon-sm"
                variant="ghost"
                aria-label="Leave the game"
                title="Leave the game?"
                description="Leaving counts as giving up."
                illustration="dash"
                confirmLabel="Leave"
                onConfirm={leaveAndGo}
              >
                <LogOutIcon />
              </ConfirmButton>
            </Tip>
          )}
        </header>
        {showHowToTip && (
          <TipBanner id={howToKey(view.mode)} illustration={bits.ui.illustration}>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              New to {bits.label}?
              <HowToPlayButton title={`How to play ${bits.label}`} illustration={bits.ui.illustration} {...bits.ui.howTo} />
            </span>
          </TipBanner>
        )}

        {view.status === 'waiting' ? (
          <WaitingRoom
            session={view}
            minPlayers={bits.minPlayers}
            teamTint={bits.teamTint}
            groupByTeam={bits.groupSeatsByTeam}
            teamLabel={bits.teamLabel}
          />
        ) : (
          bits.renderGame(send, reserve, frame)
        )}

        {view.result && (
          <ResultPanel session={view} justEnded={justEnded && !dismissed} onDismiss={() => setDismissed(true)} onLeave={leaveAndGo} />
        )}
        {view.result && view.tournamentId && playing && <TournamentFollower tournamentId={view.tournamentId} currentSessionId={view.id} />}
      </div>
    </SeatProvider>
  );
}

/** True once a session this screen watched being played has ended (not when opened afterwards). */
function useJustEnded(view: SessionView): boolean {
  const sawPlay = useRef(false);
  if (view.status === 'active') sawPlay.current = true;
  return sawPlay.current && (view.status === 'finished' || view.status === 'aborted');
}

const BANNERS: Record<Exclude<SessionBanner['kind'], 'over'>, { icon: ReactNode; className: string }> = {
  'your-turn': { icon: <SparklesIcon />, className: 'bg-primary text-primary-foreground animate-pulse' },
  'their-turn': { icon: <HourglassIcon />, className: 'bg-surface-2 text-muted-foreground' },
  'opponent-away': { icon: <WifiOffIcon />, className: 'bg-warning text-warning-foreground' },
  watching: { icon: <EyeIcon />, className: 'bg-accent text-accent-foreground' },
  waiting: { icon: <HourglassIcon />, className: 'bg-surface-2 text-foreground' },
};

function bannerText(banner: SessionBanner): string {
  switch (banner.kind) {
    case 'your-turn':
      return 'Your move!';
    case 'their-turn':
      return "Opponent's turn";
    case 'opponent-away':
      return `${banner.name} stepped away`;
    case 'watching':
      return 'Watching live';
    case 'waiting':
      return banner.missing > 0 ? `Need ${banner.missing} more` : 'Waiting to start';
    case 'over':
      return '';
  }
}

/** First-time key of a mode's "How to play" sheet; the lobby and the waiting room open it once by themselves. */
const howToKey = (mode: string) => `mode:${mode}`;
/** Banner height plus the gap under it, for modes that size their own boards from `reserve`. */
const HOW_TO_TIP_HEIGHT = 64;

/**
 * In a running game the sheet never pops up over the board: players who haven't seen it get a small
 * dismissible tip with the button instead (true while it should show).
 */
function useHowToTip(mode: string): boolean {
  const sheetUnseen = useFirstTime(howToKey(mode)).first;
  return useTipVisible(howToKey(mode)) && sheetUnseen;
}

/** Explains the status pills a newcomer can't guess: an opponent who left, and spectating. */
function BannerHint({ banner }: { banner: SessionBanner }) {
  if (banner.kind === 'opponent-away') {
    return (
      <InfoHint title="Opponent stepped away">
        They closed the game. If they don't come back within 2 minutes, you win (or the game is cancelled if it had barely started).
      </InfoHint>
    );
  }
  if (banner.kind === 'watching') {
    return (
      <InfoHint title="You're watching">
        You see every move live, but you can't play in this game. Head back to the lobby to start your own.
      </InfoHint>
    );
  }
  return null;
}

function BannerPill({ banner }: { banner: SessionBanner }) {
  return (
    <AnimatePresence mode="popLayout">
      {banner.kind !== 'over' && (
        <motion.span
          key={banner.kind}
          role="status"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.6, opacity: 0 }}
          className={cn(
            'inline-flex min-w-0 items-center gap-1.5 rounded-full px-3 py-1 font-display text-sm font-semibold [&_svg]:size-4 [&_svg]:shrink-0',
            BANNERS[banner.kind].className,
          )}
        >
          {BANNERS[banner.kind].icon}
          <span className="truncate">{bannerText(banner)}</span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** theme.css `--shell-top` (rem) in px. */
function readShellTop(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--shell-top')) * 16 || 64;
}

/** The top bar's height in px, refreshed when the window resizes. */
function useShellTop(): number {
  const [top, setTop] = useState(readShellTop);
  useEffect(() => {
    const update = () => setTop(readShellTop());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return top;
}
