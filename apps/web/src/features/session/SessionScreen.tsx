import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ModeCommand, SessionView } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, HourglassIcon, LogOutIcon } from 'lucide-react';
import { type ReactNode, Suspense, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { BoardFlipContext, FlipBoardButton, useLocalFlip } from '@/boards/BoardFlip';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useClaimNavHome } from '@/stores/navHome';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HowToPlayButton } from '@/ui/kit/HelpSheet';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { TurnCueEdge, type TurnKind } from '@/ui/kit/TurnCue';
import { tintStyle } from '@/ui/kit/tints';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { useFirstWin } from '../community/CommunityInvite';
import { withModeUi } from '../modes/registry';
import { ActionsColumn, BackToLive } from '../modes/shared/GameActions';
import type { FrameSlots, ModeUi } from '../modes/types';
import { useSeatRatings } from '../rating/useSeatRatings';
import { ReactionBoard } from '../reactions/ReactionBoard';
import { ReactionButton } from '../reactions/ReactionButton';
import { ReactionCorner } from '../reactions/ReactionCorner';
import { ReactionsProvider } from '../reactions/ReactionsProvider';
import { TournamentFollower } from '../tournaments/TournamentFollower';
import { OtherGames } from '../watch/OtherGames';
import { type ClockPosition, useClockPosition } from './clockPosition';
import { ShowResultButton } from './FinalMarks';
import { FinalPauseContext, useFinalPause } from './finalPause';
import { endedOnBoard } from './finalPosition';
import { GiveTimeButton } from './GiveTimeButton';
import { MoveStrip } from './MoveStrip';
import { OfferBadge, OfferLayer, useOfferAlerts } from './OfferBanner';
import { giftNotice, rematchAsk, type ShownOffer } from './offers';
import { useAutoOpenSession } from './openSession';
import { bannerFor, outcomeFor, type SessionBanner, viewerTeams } from './outcome';
import { ReconnectingOverlay } from './Reconnecting';
import { ResultPanel } from './ResultPanel';
import { defaultTeamTint, Seat, type SeatContextValue, SeatProvider } from './Seat';
import { useLowTimeWarning, useRichPresence } from './sessionHooks';
import { useTableSounds } from './tableSounds';
import { defaultTeamLabel } from './teams';
import { busyTurns } from './turnChime';
import { useTurnCue } from './turnCue';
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
  return (
    <ReactionsProvider session={feed.view}>
      <LoadedSession key={feed.view.id} feed={feed} view={feed.view} compact={compact} rail={rail} />
    </ReactionsProvider>
  );
}

function SessionSkeleton() {
  return (
    // The board placeholder fits the screen's height like the real board, so a game screen never scrolls while it loads.
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3 pt-2 [--board-reserve:calc(var(--shell-top)+var(--shell-bottom)+15rem)]">
      <Skeleton className="h-12" />
      <Skeleton className="h-16" />
      <Skeleton className="board-fit mx-auto aspect-square" />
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
  /** What the viewer has to do now, for the "your turn" cue; null while it isn't up to them. */
  turn: { kind: TurnKind; quiet?: boolean } | null;
  minPlayers: number;
  seatColor: SeatContextValue['seatColor'];
  teamTint: SeatContextValue['teamTint'];
  groupSeatsByTeam: boolean;
  teamLabel: (team: string) => string;
  canRematch: boolean;
  /** The mode's offers for this viewer, answered through `send`. */
  offers: (send: (command: ModeCommand) => Promise<boolean>) => ShownOffer[];
  renderGame: (
    send: (command: ModeCommand) => Promise<boolean>,
    wide: boolean,
    clocks: ClockPosition,
    frame: (slots: FrameSlots) => ReactNode,
  ) => ReactNode;
  renderCompact: (send: (command: ModeCommand) => Promise<boolean>) => ReactNode;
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
    const mine = active.some((id) => session.yourSeats.includes(id));
    const turn =
      game && session.status === 'active' && !session.flagPending
        ? ui.yourTurn
          ? ui.yourTurn(session, game)
          : mine
            ? { kind: 'move' as const }
            : null
        : null;
    const teamLabel = ui.teamLabel ?? defaultTeamLabel;
    return {
      label: i18n._(ui.label),
      describe: i18n._(ui.describeConfig(session.config)),
      ui: { illustration: ui.illustration, tint: ui.tint, ownsSeats: ui.ownsSeats, howTo: ui.howTo, home: ui.home },
      status: status && i18n._(status),
      active,
      turn,
      minPlayers: ui.minPlayers?.(session.config) ?? session.seats.length,
      seatColor: ui.seatColor,
      teamTint: ui.teamTint ?? defaultTeamTint(session),
      groupSeatsByTeam: ui.groupSeatsByTeam ?? false,
      teamLabel: (team) => i18n._(teamLabel(team)),
      canRematch: ui.canRematch?.(session) ?? true,
      offers: (send) =>
        game && ui.offers
          ? ui.offers(session, game, i18n).map(({ key, kind, text, accept, decline }) => ({
              key,
              kind,
              text,
              accept: accept && (() => send(accept)),
              decline: decline && (() => send(decline)),
            }))
          : [],
      // Mode views load on first use; the skeleton holds the board's place meanwhile.
      renderGame: (send, wide, clocks, frame) =>
        game ? (
          <Suspense fallback={<Skeleton className="board-fit mx-auto aspect-square" />}>
            <ui.GameView session={session} game={game} send={send} Seat={Seat} wide={wide} clocks={clocks} frame={frame} />
          </Suspense>
        ) : null,
      renderCompact: (send) =>
        game ? (
          <Suspense fallback={<Skeleton className="h-full" />}>
            <ui.CompactView session={session} game={game} send={send} Seat={Seat} />
          </Suspense>
        ) : null,
    };
  });
}

function LoadedSession({ feed, view, compact, rail }: { feed: SessionFeed; view: SessionView; compact: boolean; rail?: SessionRail }) {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const navigate = useNavigate();
  const me = useUser();
  const wide = useMediaQuery(WIDE_QUERY);
  const clocks = useClockPosition();
  const bits = modeBits(view, i18n);
  const flip = useLocalFlip(view.status !== 'waiting');
  const name = bits.label;
  const { accept } = feed;
  useClaimNavHome(bits.ui.home ?? 'play');

  const command = useMutation(trpc.sessions.command.mutationOptions());
  const leave = useMutation(trpc.sessions.leave.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
  const rematch = useMutation(trpc.sessions.rematch.mutationOptions({ onError: (err) => toast.error(errorMessage(err)) }));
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
  // Asked during the final pause, so the result panel shows with the invite already in it.
  const firstWin = useFirstWin(justEnded && outcomeFor(view) === 'win');

  // Everyone agreed to a rematch: follow it.
  const next = view.rematch.nextSessionId;
  const autoOpen = useAutoOpenSession();
  useEffect(() => {
    if (next)
      void autoOpen(next).then((opened) => {
        if (opened) playSound('gameStart');
      });
  }, [next, autoOpen]);

  useLowTimeWarning(view, feed.receivedAt, feed.offset);
  useTableSounds(view);
  useRichPresence(view, bits.label);
  useSessionTelemetry(view);
  const cue = useTurnCue(bits.turn?.kind ?? null, {
    live: view.status === 'active',
    busy: busyTurns(view.seats, viewerTeams(view)),
    quiet: bits.turn?.quiet,
  });

  // Offers for this viewer: the mode's (draw, takeback, a partner's call), a gift of time, a rematch.
  const offers = bits.offers(send);
  const gift = giftNotice(view, me.id, i18n);
  if (gift) offers.push({ ...gift, kind: 'time' });
  const ask = !pausing && rematchAsk(view, me.id, bits.canRematch, i18n);
  if (ask) {
    offers.push({
      ...ask,
      kind: 'rematch',
      accept: () => {
        track('rematch', { action: 'accepted', mode: view.mode });
        return rematch.mutateAsync({ id: view.id }).catch(() => undefined);
      },
      decline: () => alerts.dismiss(ask.key),
    });
  }
  const alerts = useOfferAlerts(offers);

  const boardClocks = clocks === 'board';
  const playing = view.yourSeats.length > 0;
  const ratings = useSeatRatings(view);
  const seatContext: SeatContextValue = {
    session: view,
    receivedAt: feed.receivedAt,
    offset: feed.offset,
    active: bits.active,
    seatColor: bits.seatColor,
    teamTint: bits.teamTint,
    // Wide screens with the clocks by the board have a button column for it.
    giveTimeInSeat: !(wide && boardClocks),
    ratings,
    cue,
  };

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
          <div className="relative h-dvh overflow-hidden" style={tintStyle(bits.ui.tint)}>
            {view.status === 'waiting' ? (
              <div className="flex h-full items-center justify-center gap-3">
                <Illustration name="hourglass" className="size-14" />
                <span className="font-display text-xl">
                  <Trans>Waiting for players</Trans>
                </span>
              </div>
            ) : (
              <>
                <BoardFlipContext value={flip.flipped}>{bits.renderCompact(send)}</BoardFlipContext>
                <OfferBadge alerts={alerts} />
                <ReactionCorner />
              </>
            )}
          </div>
          <ReconnectingOverlay session={view} compact />
        </FinalPauseContext>
      </SeatProvider>
    );
  }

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
            rules={
              <HowToPlayButton
                title={msg`How to play ${name}`}
                label={msg`Rules`}
                illustration={bits.ui.illustration}
                {...bits.ui.howTo}
                firstTimeKey={howToKey(view.mode)}
              />
            }
          />
        </div>
        <ReconnectingOverlay session={view} />
      </SeatProvider>
    );
  }
  // Before a local flip, your team sits at the bottom; spectators start on the first seat's side.
  const bottomTeams = playing ? viewerTeams(view) : new Set(view.seats.slice(0, 1).map((s) => s.team));
  const topSeats = view.seats.filter((s) => bottomTeams.has(s.team) === flip.flipped);
  const bottomSeats = view.seats.filter((s) => bottomTeams.has(s.team) !== flip.flipped);
  const banner = bannerFor(view, bits.active, bits.minPlayers);

  // Rules live in the lobby and the waiting room; a running game keeps just the way out.
  const title = (
    <SessionTitle
      label={bits.label}
      describe={bits.describe}
      banner={banner}
      status={bits.status}
      stacked={wide}
      flipButton={<FlipBoardButton {...flip} />}
      actions={
        <>
          <Tip label={t`Back to the lobby`}>
            <Button asChild variant="quiet" size="icon-sm" aria-label={t`Back to the lobby`}>
              <Link to={`/${bits.ui.home ?? 'play'}`}>
                <ArrowLeftIcon />
              </Link>
            </Button>
          </Tip>
          <ReactionButton />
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

  const result = view.result && !pausing && <ResultPanel session={view} justEnded={justEnded} onLeave={leaveAndGo} firstWin={firstWin} />;

  const seatColumn = (seats: typeof topSeats, size: 'bar' | 'md' | 'lg') => (
    <div className={cn('flex flex-col', size === 'lg' ? 'gap-4' : 'gap-2')}>
      {seats.map((s) => (
        <Seat key={s.id} seatId={s.id} size={size} />
      ))}
    </div>
  );
  const others = rail ? rail('column') : <OtherGames currentId={view.id} />;

  // Clocks by the board: each side's clock bar right above or below the board; wide screens keep the title
  // and the game buttons in the left column, the moves in the right one. Clocks in a panel: the big seat
  // cards beside the board (wide) or above and below it (phones), the buttons on the right.
  const frame = (slots: FrameSlots) => {
    const owns = bits.ui.ownsSeats;
    const controls = slots.backToLive ? (
      <BackToLive active={view.status === 'active'} onClick={slots.backToLive} />
    ) : pausing ? (
      <ShowResultButton onClick={skip} />
    ) : (
      result || slots.controls
    );
    const board = (
      <div className="relative size-full">
        <ReactionBoard turns={slots.boardTurns}>{slots.board}</ReactionBoard>
        {!slots.backToLive && <TurnCueEdge cue={cue} flipped={flip.flipped} />}
        <OfferLayer alerts={alerts} />
      </div>
    );
    if (wide && boardClocks) {
      return (
        <GameFrame
          board={board}
          rails={slots.rails}
          top={owns ? slots.top : topSeats.length > 0 && seatColumn(topSeats, 'bar')}
          bottom={owns ? slots.bottom : seatColumn(bottomSeats, 'bar')}
          left={
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              {title}
              {controls && (
                <ActionsColumn>
                  <div className="flex flex-col gap-2">{controls}</div>
                </ActionsColumn>
              )}
              {view.status === 'active' && view.giveTimeTo && (
                <GiveTimeButton sessionId={view.id} className="h-11 w-full gap-1.5 text-sm">
                  <HourglassIcon /> <Trans>Give them 30 s</Trans>
                </GiveTimeButton>
              )}
              {owns && slots.left}
              {others}
            </div>
          }
          side={owns ? slots.side : slots.moves && <MovesPanel moves={slots.moves} />}
        />
      );
    }
    if (wide) {
      return (
        <GameFrame
          board={board}
          rails={slots.rails}
          top={owns && slots.top}
          bottom={owns && slots.bottom}
          left={
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              {title}
              <div className="flex min-h-0 flex-1 flex-col justify-center gap-3">
                {owns ? (
                  slots.left
                ) : (
                  <>
                    {seatColumn(topSeats, 'lg')}
                    {seatColumn(bottomSeats, 'lg')}
                  </>
                )}
              </div>
              {others}
            </div>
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
    const size = boardClocks ? 'bar' : 'md';
    return (
      <GameFrame
        board={board}
        rails={slots.rails}
        top={owns ? slots.top : topSeats.length > 0 && seatColumn(topSeats, size)}
        bottom={
          owns ? (
            slots.bottom
          ) : (
            <div className="flex flex-col gap-2.5">
              {seatColumn(bottomSeats, size)}
              {/* Once over, a short phone gives the strip's row to the board: the result's Replay has every move. */}
              {slots.moves && (
                <div className={cn(result && '[@media(max-height:700px)]:hidden')}>
                  <MoveStrip {...slots.moves} />
                </div>
              )}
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
          <BoardFlipContext value={flip.flipped}>{bits.renderGame(send, wide, clocks, frame)}</BoardFlipContext>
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

/** "Classic 3+2 [Live]" with the back and leave buttons: the top of the left column on wide screens, the top row on phones. */
function SessionTitle({
  label,
  describe,
  banner,
  status,
  stacked,
  flipButton,
  actions,
}: {
  label: string;
  describe: string;
  banner: SessionBanner;
  status: string | null;
  stacked: boolean;
  flipButton: ReactNode;
  actions: ReactNode;
}) {
  return (
    <header
      className={cn(
        'flex min-w-0 gap-2',
        stacked ? 'flex-col' : 'items-center max-sm:grid max-sm:min-h-12 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-y-0.5 sm:h-12',
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {/* The side column is narrow: there a long mode name ("Chaos Duel Surprise · 10+0") wraps, a step smaller, instead of cutting off.
            On a phone the status goes below the title, leaving the action buttons a column of their own. */}
        <h1
          className={cn(
            'arcade-title min-w-0 break-words',
            stacked ? 'text-lg leading-tight' : 'line-clamp-2 text-xl leading-[1.1] max-sm:text-sm',
          )}
        >
          {label} <span className="text-accent">{describe}</span>
        </h1>
        {stacked && <span className="ml-auto">{flipButton}</span>}
      </div>
      <div className="flex min-w-0 items-center gap-2 max-sm:contents">
        <div className="flex min-w-0 items-center gap-2 max-sm:row-start-2">
          {status && (banner.kind === 'your-turn' || banner.kind === 'their-turn') ? (
            <Chip role="status" tint="star" className={WRAPPING_CHIP}>
              <span className="line-clamp-2">{status}</span>
            </Chip>
          ) : (
            <StatusChip banner={banner} />
          )}
          <StatusHint banner={banner} />
        </div>
        <span
          className={cn(
            'flex shrink-0 items-center gap-1.5 max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 max-sm:gap-0',
            stacked && 'ml-auto',
          )}
        >
          {!stacked && flipButton}
          {actions}
        </span>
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

/** A status chip with a sentence in it ("Draft: pick your piece"): it wraps onto a second line rather than cutting off. */
const WRAPPING_CHIP = 'min-w-0 shrink whitespace-normal leading-tight';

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
        <Chip role="status" tint="warning" className={WRAPPING_CHIP}>
          <span className="line-clamp-2">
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

/** First-time key of a mode's "How to play" sheet; the lobby and the waiting room open it once by themselves, never a running game. */
const howToKey = (mode: string) => `mode:${mode}`;
