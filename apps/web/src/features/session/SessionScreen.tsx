import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ModeCommand, SessionView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, LogOutIcon } from 'lucide-react';
import { type ReactNode, Suspense, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useClaimNavHome } from '@/stores/navHome';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HowToPlayButton, TipBanner, useTipVisible } from '@/ui/kit/HelpSheet';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { tintStyle } from '@/ui/kit/tints';
import { useFirstTime } from '@/ui/kit/useFirstTime';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { withModeUi } from '../modes/registry';
import type { FrameSlots, ModeUi } from '../modes/types';
import { TournamentFollower } from '../tournaments/TournamentFollower';
import { OtherGames } from '../watch/OtherGames';
import { ShowResultButton } from './FinalMarks';
import { FinalPauseContext, useFinalPause } from './finalPause';
import { endedOnBoard } from './finalPosition';
import { MoveStrip } from './MoveStrip';
import { useAutoOpenSession } from './openSession';
import { bannerFor, type SessionBanner, viewerTeams } from './outcome';
import { ReconnectingOverlay } from './Reconnecting';
import { ResultPanel } from './ResultPanel';
import { defaultTeamTint, Seat, type SeatContextValue, SeatProvider } from './Seat';
import { useLowTimeWarning, useRichPresence, useTimeGiftToast } from './sessionHooks';
import { defaultTeamLabel } from './teams';
import { type SessionFeed, useSessionFeed } from './useSessionFeed';
import { useSessionTelemetry } from './useSessionTelemetry';
import { WaitingRoom } from './WaitingRoom';

/**
 * Three columns (players, board, moves) need about 900px; below that, or on tall narrow screens, the
 * game stacks: header, top players, board, bottom players, buttons.
 */
const WIDE_QUERY = '(min-width: 1024px), (min-width: 900px) and (min-aspect-ratio: 5/4)';

/** Minis of other games: a column beside the board on wide screens, a strip above the game on phones. */
export type SessionRail = (layout: 'column' | 'strip') => ReactNode;

/**
 * /s/$id: any live session, for players and spectators. `rail` (Watch all's focus view) replaces the
 * room's other games that wide screens show beside the board.
 */
export function SessionScreen({ id, rail }: { id: string; rail?: SessionRail }) {
  const { t } = useLingui();
  const feed = useSessionFeed(id);
  const compact = useIsCompact();
  const navigate = useNavigate();
  const closedTable = feed.view?.status === 'waiting';

  // The server doesn't know this session (a stale link, a table that closed, a wiped dev database):
  // say so once and swap this history entry for the lobby, so Back or a reload can't land here again.
  useEffect(() => {
    if (!feed.notFound) return;
    toast(closedTable ? t`That table closed` : t`That game isn't around anymore`, { id: `gone-${id}` });
    void navigate({ to: '/play', replace: true });
  }, [feed.notFound, closedTable, id, navigate, t]);

  if (feed.notFound || (feed.error && !feed.view)) {
    return (
      <EmptyState
        illustration="ghost"
        title={feed.notFound ? msg`Game not found` : msg`Couldn't load this game`}
        description={feed.notFound ? msg`Taking you to the lobby.` : (feed.error ?? undefined)}
        action={
          <Button asChild>
            <Link to="/play">
              <Trans>To the lobby</Trans>
            </Link>
          </Button>
        }
        className="mt-10"
      />
    );
  }
  if (!feed.view)
    return compact ? (
      <div className="grid h-dvh place-items-center">
        <Trans>Loading…</Trans>
      </div>
    ) : (
      <SessionSkeleton />
    );
  return <LoadedSession feed={feed} view={feed.view} compact={compact} rail={rail} />;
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

/** Everything the screen needs from the session's mode, with the mode's types resolved and its words in the page language. */
interface ModeBits {
  label: string;
  describe: string;
  ui: Pick<ModeUi<'standard'>, 'illustration' | 'tint' | 'ownsSeats' | 'howTo' | 'home'>;
  /** The mode's own words for the status chip while the game is on (a draft), or null. */
  status: string | null;
  active: string[];
  minPlayers: number;
  seatColor: SeatContextValue['seatColor'];
  teamTint: SeatContextValue['teamTint'];
  groupSeatsByTeam: boolean;
  teamLabel: (team: string) => string;
  renderGame: (send: (command: ModeCommand) => Promise<boolean>, wide: boolean, frame: (slots: FrameSlots) => ReactNode) => ReactNode;
  renderCompact: () => ReactNode;
}

function modeBits(view: SessionView, i18n: I18n): ModeBits {
  return withModeUi(view, (ui, session) => {
    const game = session.game;
    const running = Object.entries(session.clocks ?? {})
      .filter(([, c]) => c.running)
      .map(([clock]) => clock);
    const active =
      game && ui.activeSeats ? ui.activeSeats(session, game) : session.seats.filter((s) => running.includes(s.clock)).map((s) => s.id);
    const status = game && session.status === 'active' ? (ui.statusText?.(session, game) ?? null) : null;
    const teamLabel = ui.teamLabel ?? defaultTeamLabel;
    return {
      label: i18n._(ui.label),
      describe: i18n._(ui.describeConfig(session.config)),
      ui: { illustration: ui.illustration, tint: ui.tint, ownsSeats: ui.ownsSeats, howTo: ui.howTo, home: ui.home },
      status: status && i18n._(status),
      active,
      minPlayers: ui.minPlayers?.(session.config) ?? session.seats.length,
      seatColor: ui.seatColor,
      teamTint: ui.teamTint ?? defaultTeamTint(session),
      groupSeatsByTeam: ui.groupSeatsByTeam ?? false,
      teamLabel: (team) => i18n._(teamLabel(team)),
      // Mode views load on first use; the skeleton holds the board's place meanwhile.
      renderGame: (send, wide, frame) =>
        game ? (
          <Suspense fallback={<Skeleton className="board-fit mx-auto aspect-square" />}>
            <ui.GameView session={session} game={game} send={send} Seat={Seat} wide={wide} frame={frame} />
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

function LoadedSession({ feed, view, compact, rail }: { feed: SessionFeed; view: SessionView; compact: boolean; rail?: SessionRail }) {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const navigate = useNavigate();
  const wide = useMediaQuery(WIDE_QUERY);
  // The "+30 s" tip costs a phone board about 80px: only offer it where the board keeps its size.
  const roomForTip = useMediaQuery('(min-height: 820px)');
  const bits = modeBits(view, i18n);
  const name = bits.label;
  const { accept } = feed;
  useClaimNavHome(bits.ui.home ?? 'play');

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
  // A game that ended with a move on the board holds its final position for a moment before the result comes in.
  const { pausing, skip } = useFinalPause(view.id, justEnded && endedOnBoard(view));

  // Everyone agreed to a rematch: follow it.
  const next = view.rematch.nextSessionId;
  const autoOpen = useAutoOpenSession();
  useEffect(() => {
    if (next) void autoOpen(next);
  }, [next, autoOpen]);

  useLowTimeWarning(view, feed.receivedAt, feed.offset);
  useTimeGiftToast(view);
  useRichPresence(view, bits.label);
  useSessionTelemetry(view);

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
  const toLobby = () => void navigate({ to: `/${bits.ui.home ?? 'play'}` });
  const leaveAndGo = () => {
    if (view.status === 'waiting') track('table', { action: 'left', mode: view.mode });
    if (playing) leave.mutate({ id: view.id }, { onSettled: toLobby });
    else toLobby();
  };

  if (compact) {
    return (
      <SeatProvider value={seatContext}>
        <FinalPauseContext value={pausing}>
          <div className="h-dvh overflow-hidden" style={tintStyle(bits.ui.tint)}>
            {view.status === 'waiting' ? (
              <div className="flex h-full items-center justify-center gap-3">
                <Illustration name="hourglass" className="size-14" />
                <span className="font-display text-xl">
                  <Trans>Waiting for players</Trans>
                </span>
              </div>
            ) : (
              bits.renderCompact()
            )}
          </div>
          <ReconnectingOverlay session={view} compact />
        </FinalPauseContext>
      </SeatProvider>
    );
  }

  const howTo = (label: MessageDescriptor, firstTime: boolean, className?: string) => (
    <HowToPlayButton
      title={msg`How to play ${name}`}
      label={label}
      illustration={bits.ui.illustration}
      {...bits.ui.howTo}
      firstTimeKey={firstTime ? howToKey(view.mode) : undefined}
      className={className}
    />
  );

  if (view.status === 'waiting') {
    return (
      <SeatProvider value={seatContext}>
        <div style={tintStyle(bits.ui.tint)}>
          <WaitingRoom
            session={view}
            label={bits.label}
            describe={bits.describe}
            minPlayers={bits.minPlayers}
            teamTint={bits.teamTint}
            groupByTeam={bits.groupSeatsByTeam}
            teamLabel={bits.teamLabel}
            rules={howTo(msg`Rules`, true)}
          />
        </div>
        <ReconnectingOverlay session={view} />
      </SeatProvider>
    );
  }
  // Your team sits at the bottom; spectators see it from the first seat's side.
  const bottomTeams = playing ? viewerTeams(view) : new Set(view.seats.slice(0, 1).map((s) => s.team));
  const topSeats = view.seats.filter((s) => !bottomTeams.has(s.team));
  const bottomSeats = view.seats.filter((s) => bottomTeams.has(s.team));
  const banner = bannerFor(view, bits.active, bits.minPlayers);

  const title = (
    <SessionTitle
      label={bits.label}
      describe={bits.describe}
      banner={banner}
      status={bits.status}
      stacked={wide}
      actions={
        <>
          <Tip label={t`Back to the lobby`}>
            <Button asChild variant="quiet" size="icon-sm" aria-label={t`Back to the lobby`}>
              <Link to={`/${bits.ui.home ?? 'play'}`}>
                <ArrowLeftIcon />
              </Link>
            </Button>
          </Tip>
          {/* Phones need the room for the game's name: the label stays for screen readers, only the icon shows. */}
          {howTo(msg`Rules`, false, wide ? undefined : 'w-9 gap-0 px-0 text-[0px]')}
          {view.status === 'active' && playing && (
            <Tip label={t`Leave the game (counts as giving up)`}>
              <ConfirmButton
                size="icon-sm"
                variant="quiet"
                aria-label={t`Leave the game`}
                title={msg`Leave the game?`}
                description={msg`Leaving counts as giving up.`}
                illustration="dash"
                confirmLabel={msg`Leave`}
                onConfirm={leaveAndGo}
              >
                <LogOutIcon />
              </ConfirmButton>
            </Tip>
          )}
        </>
      }
    />
  );

  // One tip at a time: "how to play" first, then the "+30 s" button once a timed game offers it.
  const howToTip = showHowToTip ? (
    <TipBanner id={howToKey(view.mode)} illustration={bits.ui.illustration}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Trans>New to {name}?</Trans>
        <HowToPlayButton title={msg`How to play ${name}`} illustration={bits.ui.illustration} {...bits.ui.howTo} />
      </span>
    </TipBanner>
  ) : (
    (wide || roomForTip) &&
    view.giveTimeTo && (
      <TipBanner id="give-time" illustration="hourglass">
        <Trans>Feeling generous? Tap +30 s by your opponent's clock to give them more time.</Trans>
      </TipBanner>
    )
  );

  const result = view.result && !pausing && <ResultPanel session={view} justEnded={justEnded} onLeave={leaveAndGo} />;

  const seatColumn = (seats: typeof topSeats, size: 'md' | 'lg') => (
    <div className={cn('flex flex-col', size === 'lg' ? 'gap-4' : 'gap-2')}>
      {seats.map((s) => (
        <Seat key={s.id} seatId={s.id} size={size} />
      ))}
    </div>
  );

  // Wide: the title and players on the left, the board in the middle, the moves and buttons on the right.
  // Stacked: players above and below the board, a one-line move strip, buttons at the bottom.
  const frame = (slots: FrameSlots) => {
    const owns = bits.ui.ownsSeats;
    const controls = pausing ? <ShowResultButton onClick={skip} /> : result || slots.controls;
    if (wide) {
      return (
        <GameFrame
          board={slots.board}
          rails={slots.rails}
          top={owns && slots.top}
          bottom={owns && slots.bottom}
          left={
            <>
              {title}
              {howToTip}
              {owns ? (
                slots.left
              ) : (
                <>
                  {seatColumn(topSeats, 'lg')}
                  {seatColumn(bottomSeats, 'lg')}
                </>
              )}
              {rail ? rail('column') : <OtherGames currentId={view.id} />}
            </>
          }
          side={
            <>
              {owns ? slots.side : slots.moves && <MovesPanel moves={slots.moves} />}
              {controls && <div className={cn('flex flex-col gap-2', !owns && !slots.moves && 'mt-auto')}>{controls}</div>}
            </>
          }
        />
      );
    }
    return (
      <GameFrame
        board={slots.board}
        rails={slots.rails}
        top={owns ? slots.top : topSeats.length > 0 && seatColumn(topSeats, 'md')}
        bottom={
          owns ? (
            slots.bottom
          ) : (
            <div className="flex flex-col gap-2.5">
              {seatColumn(bottomSeats, 'md')}
              {slots.moves && <MoveStrip {...slots.moves} />}
            </div>
          )
        }
        controls={controls}
      />
    );
  };

  return (
    <SeatProvider value={seatContext}>
      <FinalPauseContext value={pausing}>
        <div className="flex flex-col gap-2" style={tintStyle(bits.ui.tint)}>
          {!wide && rail?.('strip')}
          {!wide && title}
          {!wide && howToTip}
          {bits.renderGame(send, wide, frame)}
          {result && view.tournamentId && playing && <TournamentFollower tournamentId={view.tournamentId} currentSessionId={view.id} />}
        </div>
      </FinalPauseContext>
      <ReconnectingOverlay session={view} />
    </SeatProvider>
  );
}

/** The right column's move list on wide screens. */
function MovesPanel({ moves }: { moves: NonNullable<FrameSlots['moves']> }) {
  return (
    <Panel className="flex min-h-0 flex-1 flex-col gap-1 p-2.5">
      <span className="arcade-label px-1.5 pt-1 text-sm text-accent">
        <Trans>Moves</Trans>
      </span>
      <MoveList {...moves} className="min-h-0 flex-1" />
    </Panel>
  );
}

/** "Classic 3+2 [Live]" with the back, rules and leave buttons. Stacked in the left column on wide screens, one row on phones. */
function SessionTitle({
  label,
  describe,
  banner,
  status,
  stacked,
  actions,
}: {
  label: string;
  describe: string;
  banner: SessionBanner;
  status: string | null;
  stacked: boolean;
  actions: ReactNode;
}) {
  return (
    <header className={cn('flex min-w-0 gap-2', stacked ? 'flex-col' : 'h-12 items-center')}>
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <h1 className="arcade-title min-w-0 truncate text-xl leading-tight max-[380px]:text-lg">{label}</h1>
        {status && (banner.kind === 'your-turn' || banner.kind === 'their-turn') ? (
          <Chip role="status" tint="star" className="min-w-0 shrink">
            <span className="truncate">{status}</span>
          </Chip>
        ) : (
          <StatusChip banner={banner} />
        )}
        <StatusHint banner={banner} />
      </div>
      <div className={cn('flex items-center gap-1.5', stacked ? 'justify-between' : 'shrink-0')}>
        <span className={cn('arcade-label truncate text-xs text-accent', !stacked && 'hidden')}>{describe}</span>
        <span className="flex items-center gap-1.5">{actions}</span>
      </div>
    </header>
  );
}

/** True once a session this screen watched being played has ended (not when opened afterwards). */
function useJustEnded(view: SessionView): boolean {
  const sawPlay = useRef(false);
  if (view.status === 'active') sawPlay.current = true;
  return sawPlay.current && (view.status === 'finished' || view.status === 'aborted');
}

/** The status chip beside the title: whose move, someone away, watching, or over. */
function StatusChip({ banner }: { banner: SessionBanner }) {
  switch (banner.kind) {
    case 'your-turn':
      return (
        <Chip role="status" tint="primary">
          <Trans>Your move</Trans>
        </Chip>
      );
    case 'their-turn':
      return (
        <Chip role="status" tint="pink">
          <Trans>Live</Trans>
        </Chip>
      );
    case 'opponent-away': {
      const name = banner.name;
      return (
        <Chip role="status" tint="warning" className="min-w-0 shrink">
          <span className="truncate">
            <Trans>{name} stepped away</Trans>
          </span>
        </Chip>
      );
    }
    case 'watching':
      return (
        <Chip role="status" tint="accent">
          <Trans>Watching</Trans>
        </Chip>
      );
    case 'paused':
      return (
        <Chip role="status" tint="warning">
          <Trans>Paused</Trans>
        </Chip>
      );
    case 'waiting':
      return (
        <Chip role="status">
          <Trans>Waiting</Trans>
        </Chip>
      );
    case 'over':
      return (
        <Chip role="status">
          <Trans>Game over</Trans>
        </Chip>
      );
  }
}

/** Explains the status chips a newcomer can't guess: an opponent who left, and spectating. */
function StatusHint({ banner }: { banner: SessionBanner }) {
  if (banner.kind === 'opponent-away') {
    return (
      <InfoHint title={msg`Opponent stepped away`}>
        <Trans>
          They closed the game. If they don't come back within 2 minutes, you win (or the game is cancelled if it had barely started).
        </Trans>
      </InfoHint>
    );
  }
  if (banner.kind === 'paused') {
    return (
      <InfoHint title={msg`Out of time`}>
        <Trans>
          A clock ran out. The other side can take the win, or give 2:00 and keep playing. If they don't answer in 30 seconds, they win.
        </Trans>
      </InfoHint>
    );
  }
  if (banner.kind === 'watching') {
    return (
      <InfoHint title={msg`You're watching`}>
        <Trans>You see every move live, but you can't play in this game. Head back to the lobby to start your own.</Trans>
      </InfoHint>
    );
  }
  return null;
}

/** First-time key of a mode's "How to play" sheet; the lobby and the waiting room open it once by themselves. */
const howToKey = (mode: string) => `mode:${mode}`;

/**
 * In a running game the sheet never pops up over the board: players who haven't seen it get a small
 * dismissible tip with the button instead (true while it should show).
 */
function useHowToTip(mode: string): boolean {
  const sheetUnseen = useFirstTime(howToKey(mode)).first;
  return useTipVisible(howToKey(mode)) && sheetUnseen;
}
