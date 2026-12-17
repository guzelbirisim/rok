import { i18n } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { type MoveInput, moveToUci, START_FEN } from '@rok/rules';
import { formatPoints, type SimulBoardView, type SimulView, waitsForHost } from '@rok/shared';
import { Chess } from 'chess.js';
import { EqualIcon, FlagIcon, LayoutGridIcon, SkipForwardIcon, XIcon } from 'lucide-react';
import { type CSSProperties, type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { useBoardFlipped } from '@/boards/BoardFlip';
import { type Rails, railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { GameFrame } from '@/boards/GameFrame';
import { MiniBoard, type MiniPlayer } from '@/boards/MiniBoard';
import { MoveList } from '@/boards/MoveList';
import { useMoveKeys } from '@/boards/moveKeys';
import { positionAt, useMoveViewer } from '@/boards/moveViewer';
import { type PremoveControl, usePremove } from '@/boards/usePremove';
import { localStore } from '@/lib/storage';
import { useElementSize } from '@/lib/useElementSize';
import { cn } from '@/lib/utils';
import { useQueuedPremove } from '@/stores/premoves';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { Clock } from '@/ui/kit/Clock';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { PlayerCard, SideMark } from '@/ui/kit/PlayerChip';
import { TurnCueText, turnCueCard } from '@/ui/kit/TurnCue';
import { Switch } from '@/ui/switch';
import { Tip } from '@/ui/tooltip';
import { ClockBar } from '../../session/ClockBar';
import { clockAtReceipt } from '../../session/clockMath';
import { BoardEndMarks } from '../../session/FinalMarks';
import { MoveStrip } from '../../session/MoveStrip';
import { CompactResult, StoredGameLinks } from '../../session/ResultPanel';
import { LOW_MS, type SeatContextValue, useSeatContext } from '../../session/Seat';
import { seatLine } from '../../session/seatLine';
import { ACTION_BUTTON, ActionRow, RESIGN_BUTTON } from '../shared/GameActions';
import { usePendingWrite } from '../shared/pendingWrite';
import type { CompactViewProps, GameViewProps } from '../types';
import { useSimulBoards } from './boardStore';
import { boardBadge, boardOutcomeFor, firstBoard, type HostPremove, hostPremoveStep, nextWaitingBoard } from './simulNav';

type Send = GameViewProps<'simul'>['send'];
type Color = SimulBoardView['hostColor'];
type Side = 'host' | 'friend';

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white');
const otherSide = (side: Side): Side => (side === 'host' ? 'friend' : 'host');
const colorOf = (board: SimulBoardView, side: Side): Color => (side === 'host' ? board.hostColor : other(board.hostColor));
const seatOf = (board: SimulBoardView, side: Side) => (side === 'host' ? 'host' : board.seat);

/** Spectators start on the host's side, even when the host's color alternates between boards. */
function useBottomSide(side: Side | null): Side {
  const normal = side ?? 'host';
  return useBoardFlipped() ? otherSide(normal) : normal;
}

/** Sends a move on `board` without showing it first (a premove played on a board that isn't shown big). */
function sendMove(send: Send, board: SimulBoardView, move: MoveInput): boolean {
  const uci = moveToUci(move);
  if (!board.legalMoves.includes(uci)) return false;
  void send({ type: 'move', board: board.seat, uci, ply: board.moves.length });
  return true;
}

const AUTO_JUMP_KEY = 'chessdc.simul.autoJump';

/**
 * A clock as of the view's arrival (`since`, device time), from the screen's last server reading, so
 * a clock mounted later (layout switch, PiP) counts from then instead of jumping back; null for untimed simuls.
 */
function readClock(ctx: SeatContextValue, key: string): { ms: number; running: boolean; since: number } | null {
  const reading = ctx.session.clocks?.[key];
  if (!reading) return null;
  return {
    ms: clockAtReceipt(reading.remainingMs, reading.running, ctx.receivedAt, ctx.session.serverNow, ctx.offset),
    running: reading.running,
    since: ctx.receivedAt,
  };
}

function nameOn(ctx: SeatContextValue, board: SimulBoardView, side: Side): string {
  const seatId = seatOf(board, side);
  if (ctx.session.yourSeats.includes(seatId)) return i18n._(msg`You`);
  const number = board.number;
  return ctx.session.seats.find((s) => s.id === seatId)?.user?.name ?? (side === 'host' ? i18n._(msg`Host`) : i18n._(msg`Board ${number}`));
}

function miniPlayer(ctx: SeatContextValue, board: SimulBoardView, side: Side): MiniPlayer {
  const clock = readClock(ctx, side === 'host' ? board.hostClock : board.friendClock);
  const color = colorOf(board, side);
  return {
    name: nameOn(ctx, board, side),
    color,
    clock,
    active: board.outcome === null && board.turn === color,
    you: ctx.session.yourSeats.includes(seatOf(board, side)),
  };
}

type SeatSize = 'bar' | 'md' | 'sm';

/** One side of one board: the host's card shows the host's clock on this board, not a session-wide one. */
function BoardSeat({ board, side, size = 'md' }: { board: SimulBoardView; side: Side; size?: SeatSize }) {
  const { t, i18n } = useLingui();
  const boardNumber = board.number;
  const ctx = useSeatContext();
  const seatId = seatOf(board, side);
  const seat = ctx.session.seats.find((s) => s.id === seatId);
  if (!seat?.user) return null;
  const color = colorOf(board, side);
  const clock = readClock(ctx, side === 'host' ? board.hostClock : board.friendClock);
  const active = ctx.session.status === 'active' && board.outcome === null && board.turn === color;
  const you = ctx.session.yourSeats.includes(seatId);
  const cue = you && active ? ctx.cue : null;
  const name = you ? t`You` : seat.user.name;
  if (size === 'bar') {
    return (
      <ClockBar
        name={name}
        color={color}
        clock={clock}
        lowMs={LOW_MS}
        yours={you}
        active={active}
        cue={cue}
        away={!seat.connected}
        subtitle={side === 'host' ? t`Host` : t`Board ${boardNumber}`}
      />
    );
  }
  if (size === 'sm') {
    return (
      <div
        data-active={active || undefined}
        title={seat.user.name}
        className={cn(
          'flex h-8 min-w-0 items-center gap-1.5 rounded-[10px] border-2 border-ink bg-card py-1 pr-1 pl-2 whitespace-nowrap',
          cue ? turnCueCard(cue) : 'data-active:border-white/60',
        )}
      >
        <SideMark color={color} size="xs" />
        <span className="arcade-label min-w-0 flex-1 truncate text-xs">{cue ? <TurnCueText kind={cue.kind} /> : name}</span>
        {clock && (
          <Clock
            ms={clock.ms}
            running={clock.running}
            since={clock.since}
            lowMs={LOW_MS}
            yours={you}
            size="sm"
            className="h-6 min-w-0 rounded-lg border-2 px-1.5 text-sm [&>svg]:hidden"
          />
        )}
      </div>
    );
  }
  return (
    <PlayerCard
      user={{ name, avatarUrl: seat.user.avatarUrl }}
      color={color}
      connection={seat.connected ? 'online' : 'away'}
      active={active}
      cue={cue}
      clock={
        clock && <Clock ms={clock.ms} running={clock.running} since={clock.since} lowMs={LOW_MS} yours={you} className="[&>svg]:hidden" />
      }
      subtitle={seatLine(
        { color, active, you, connected: seat.connected, label: side === 'host' ? t`Host` : t`Board ${boardNumber}` },
        i18n,
      )}
      className={cue ? undefined : 'shadow-[0_6px_0_var(--ink)]'}
    />
  );
}

/** A move shown on the big board before the server confirms it. */
interface PendingMove {
  from: string;
  to: string;
  uci: string;
  fen: string;
}

/** What `BoardPlay` hands its layout: the big board, either side's seat, and the pieces each side has taken on this board. */
interface BoardParts {
  big: ReactNode;
  seat: (position: 'top' | 'bottom', size?: SeatSize) => ReactNode;
  rails: Rails;
}

/**
 * One board in play: the big board, playable when it's the viewer's move there, with the move shown at
 * once (optimistic), its two seats, and capture rails that count that move too.
 */
function BoardPlay({
  sessionId,
  board,
  side,
  send,
  onMoved,
  premoves = false,
  hostPremove,
  playRef,
  viewing = null,
  children,
}: {
  sessionId: string;
  board: SimulBoardView;
  /** The viewer's side on this board; null for spectators. */
  side: Side | null;
  send: Send;
  /** Right after the viewer moved here (the host jumps on). */
  onMoved?: () => void;
  /** A friend's premoves on their one board. */
  premoves?: boolean;
  /** The host's premove on this board, kept per board by `useHostPremoves`; takes the moves shown here now. */
  hostPremove?: (shownPlies: number) => PremoveControl;
  /** Set to this board's move function, so a host premove played here shows at once like a normal move. */
  playRef?: { current: ((move: MoveInput) => boolean) | null };
  /** An earlier move to show instead of the live position (-1 = the start), view only; null = live. */
  viewing?: number | null;
  children: (parts: BoardParts) => ReactNode;
}) {
  const { pending, run } = usePendingWrite<PendingMove>(`${board.seat}:${board.moves.length}`);
  const color = side && colorOf(board, side);
  const bottom = useBottomSide(side);
  const orientation = colorOf(board, bottom);
  function onMove(move: MoveInput): boolean {
    const uci = moveToUci(move);
    if (!board.legalMoves.includes(uci)) return false;
    const chess = new Chess(board.fen);
    chess.move(move);
    const ply = board.moves.length;
    run({ from: move.from, to: move.to, uci, fen: chess.fen() }, () => send({ type: 'move', board: board.seat, uci, ply }));
    onMoved?.();
    return true;
  }
  if (playRef) playRef.current = onMove;
  const premove = usePremove({
    id: `${sessionId}:${board.seat}`,
    fen: pending?.fen ?? board.fen,
    myColor: color,
    onMove,
    enabled: premoves && viewing === null && board.outcome === null,
  });
  const premoveControl = hostPremove ? hostPremove(board.moves.length + (pending ? 1 : 0)) : premoves ? premove : undefined;
  const ucis = board.moves.map((m) => m.uci);
  if (pending) ucis.push(pending.uci);
  // Switching boards is a jump, not a move: the trays start over and nothing flies.
  const { trays, flights } = useCaptureTrays(board.initialFen, ucis, { source: board.seat, shownPly: viewing });
  const past = useMemo(
    () => (viewing === null ? null : positionAt(board.initialFen, board.moves, viewing)),
    [board.initialFen, board.moves, viewing],
  );
  return children({
    big: past ? (
      <Board8
        key={board.seat}
        fen={past.fen}
        orientation={orientation}
        movable={null}
        lastMove={past.lastMove}
        reserve={0}
        className="w-full"
      />
    ) : (
      <Board8
        // A fresh board per seat: pieces never slide from one board's position to another's.
        key={board.seat}
        fen={pending?.fen ?? board.fen}
        orientation={orientation}
        movable={!pending && board.legalMoves.length > 0 ? color : null}
        onMove={onMove}
        premove={premoveControl}
        lastMove={pending ? { from: pending.from, to: pending.to } : board.lastMove}
        flights={flights}
        reserve={0}
        className="w-full"
        overlay={<BoardEndMarks fen={board.fen} orientation={orientation} outcome={board.outcome} />}
      />
    ),
    seat: (position, size) => <BoardSeat board={board} side={position === 'bottom' ? bottom : otherSide(bottom)} size={size} />,
    rails: railsFor(trays, orientation),
  });
}

/**
 * Phone strips: at least 84px per mini (pieces stay readable on a 360px phone), more when the boards
 * fit wider, at least 4 slots so a short simul doesn't eat the big board's height. Past 4 boards the
 * strip swipes sideways.
 */
const STRIP_MIN_PX = 84;
const STRIP_GAP_PX = 8;
function stripWidth(count: number): string {
  const slots = Math.max(count, 4);
  return `max(${STRIP_MIN_PX}px, calc((100% - ${(slots - 1) * STRIP_GAP_PX}px) / ${slots}))`;
}

/** The other boards as minis; tap one to show it big. `side` is the unflipped perspective. */
function Rail({
  boards,
  current,
  side,
  onSelect,
  strip = false,
  premoved,
  className,
}: {
  boards: SimulBoardView[];
  current: string | null;
  side: Side;
  onSelect?: (seat: string) => void;
  /** The phone strip: one swipeable row, no names or clocks (the big board's seats show them). */
  strip?: boolean;
  /** Boards where the host has a premove waiting. */
  premoved?: (seat: string) => boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const ctx = useSeatContext();
  const host = side === 'host' && ctx.session.yourSeats.includes('host');
  const bottom = useBottomSide(side);
  const top = otherSide(bottom);
  const row = useRef<HTMLDivElement | null>(null);
  const [measure, { width }] = useElementSize<HTMLDivElement>();
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      row.current = el;
      measure(el);
    },
    [measure],
  );
  const shown = boards.findIndex((b) => b.seat === current);
  // Keep the board shown big in view in the strip (Next, Auto next and N pick boards off screen). Also
  // on resize: the strip has no width until the frame has laid out the screen.
  useEffect(() => {
    const mini = row.current?.children[shown];
    if (!strip || !width || !row.current || !(mini instanceof HTMLElement)) return;
    const left = mini.offsetLeft - row.current.offsetLeft - STRIP_GAP_PX;
    const right = left + mini.offsetWidth + 2 * STRIP_GAP_PX - row.current.clientWidth;
    if (left < row.current.scrollLeft) row.current.scrollTo({ left, behavior: 'smooth' });
    else if (right > row.current.scrollLeft) row.current.scrollTo({ left: right, behavior: 'smooth' });
  }, [strip, shown, width]);
  return (
    <div
      ref={ref}
      className={cn(
        strip
          ? // The padding keeps the glow and selection rings inside the scroll box; the margin cancels it.
            '-m-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none]'
          : 'grid gap-x-2 gap-y-2',
        className,
      )}
      style={strip ? ({ '--mini': stripWidth(boards.length) } as CSSProperties) : undefined}
    >
      {boards.map((b) => {
        const theirOffer = host && b.drawOffer !== null && b.drawOffer !== b.hostColor;
        const number = b.number;
        const friend = nameOn(ctx, b, 'friend');
        return (
          <MiniBoard
            key={b.seat}
            fen={b.fen}
            orientation={colorOf(b, bottom)}
            lastMove={b.lastMove}
            check={b.check ? b.turn : null}
            top={strip ? undefined : miniPlayer(ctx, b, top)}
            bottom={strip ? undefined : miniPlayer(ctx, b, bottom)}
            badge={boardBadge(b.outcome) ?? (theirOffer ? t`Draw?` : b.seat !== current && premoved?.(b.seat) ? t`Premove` : null)}
            glow={host && ctx.session.status === 'active' && waitsForHost(b)}
            selected={b.seat === current}
            onSelect={onSelect && (() => onSelect(b.seat))}
            label={t`Board ${number}: ${friend}`}
            className={strip ? 'w-(--mini) shrink-0' : undefined}
          />
        );
      })}
    </div>
  );
}

function BoardLabel({ number }: { number: number }) {
  return <Trans>Board {number}</Trans>;
}

/** "Host 2½ – 1½" in the viewer's language. */
function useScoreLine(score: SimulView['score']): string {
  const { t } = useLingui();
  const host = formatPoints(score.host);
  const friends = formatPoints(score.friends);
  return t`Host ${host} – ${friends}`;
}

/** `small` on the host's phone row, so the score and Auto next share one line and the big board keeps its height. */
function ScoreLine({ game, small, className }: { game: SimulView; small?: boolean; className?: string }) {
  const { t } = useLingui();
  const scoreLine = useScoreLine(game.score);
  const left = game.boards.filter((b) => b.outcome === null).length;
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center gap-y-1', small ? 'gap-x-1.5' : 'gap-x-2', className)}>
      <span className={cn('font-display leading-tight whitespace-nowrap', small ? 'text-base' : 'text-lg')}>{scoreLine}</span>
      <span className="arcade-label text-xs text-muted-foreground">
        {left > 0 ? t`${plural(left, { one: '# on', other: '# on' })}` : t`All done`}
      </span>
      <InfoHint title={msg`Score`}>
        <Trans>A win is 1 point and a draw ½. When every board is over, the side with more points wins.</Trans>
      </InfoHint>
    </div>
  );
}

/** Draw, abort and resign for one board. The other side's draw offer shows over the board (the screen's offer banner). */
function BoardActions({ board, side, send, lead }: { board: SimulBoardView; side: Side; send: Send; lead?: ReactNode }) {
  const { t } = useLingui();
  const number = board.number;
  const color = colorOf(board, side);
  if (board.outcome) return lead ? <ActionRow>{lead}</ActionRow> : null;
  const offered = board.drawOffer === color;
  return (
    <ActionRow>
      {lead}
      {board.canAbort && (
        <Tip label={t`Cancel this board before it gets going. Nobody wins or loses.`}>
          <Button variant="secondary" className={ACTION_BUTTON} onClick={() => void send({ type: 'abort', board: board.seat })}>
            <XIcon /> <Trans>Abort</Trans>
          </Button>
        </Tip>
      )}
      <Tip label={offered ? t`Waiting for their answer` : t`Offer a draw on this board`}>
        <Button
          variant="secondary"
          className={ACTION_BUTTON}
          disabled={offered}
          onClick={() => void send({ type: 'draw', board: board.seat, action: 'offer' })}
        >
          <EqualIcon /> {offered ? <Trans>Offered</Trans> : <Trans context="button">Draw</Trans>}
        </Button>
      </Tip>
      <Tip label={t`Give up this board`}>
        <ConfirmButton
          variant="secondary"
          className={RESIGN_BUTTON}
          title={t`Resign this board?`}
          description={side === 'host' ? t`Board ${number} goes to your friend. The other boards play on.` : t`The host wins your board.`}
          illustration="raisedHand"
          confirmLabel={t`Resign`}
          onConfirm={() => void send({ type: 'resign', board: board.seat })}
        >
          <FlagIcon /> <Trans>Resign</Trans>
        </ConfirmButton>
      </Tip>
    </ActionRow>
  );
}

/** The host's "Jump to the next board after I move" setting, remembered on this device. */
function useAutoJump(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => localStore.get(AUTO_JUMP_KEY) !== 'off');
  return [
    on,
    (next) => {
      setOn(next);
      localStore.set(AUTO_JUMP_KEY, next ? 'on' : 'off');
    },
  ];
}

function AutoJumpSwitch({ on, onChange, short }: { on: boolean; onChange: (on: boolean) => void; short?: boolean }) {
  const id = useId();
  return (
    <span className={cn('flex items-center', short ? 'gap-1.5' : 'gap-2')}>
      <Switch id={id} checked={on} onCheckedChange={onChange} />
      <label htmlFor={id} className="text-sm font-semibold leading-tight">
        {short ? <Trans>Auto next</Trans> : <Trans>Jump to the next board after I move</Trans>}
      </label>
      {short && (
        <InfoHint title={msg`Auto next`}>
          <Trans>After you move, the next board that waits for you opens by itself.</Trans>
        </InfoHint>
      )}
    </span>
  );
}

/** Up to 3 minis per row on wide side columns. */
const railColumns = (count: number) => (count > 4 ? 'grid-cols-3' : 'grid-cols-2');

/** The board shown big: the viewer's pick while it exists, else where the view says to start. */
function shownBoard(game: SimulView, picked: string | null | undefined): SimulBoardView | undefined {
  const seat = picked && game.boards.some((b) => b.seat === picked) ? picked : firstBoard(game);
  return game.boards.find((b) => b.seat === seat);
}

/** This session's picked board, kept in the store so it survives the view being rebuilt (PiP). */
function usePickedBoard(sessionId: string): [string | null, (seat: string | null) => void] {
  const picked = useSimulBoards((s) => s.picked[sessionId] ?? null);
  const pick = useSimulBoards((s) => s.pick);
  return [picked, useCallback((seat: string | null) => pick(sessionId, seat), [pick, sessionId])];
}

const DROP_FLASH_MS = 450;
const NO_HOST_PREMOVES: Record<string, HostPremove> = {};

/**
 * The host's premoves, one per board. A premove waits on its board while the host looks at other
 * boards and plays there as soon as that board's friend replies (dropped if it's no longer legal).
 * Both views run it, so premoves queued in the full view stay through PiP and still play there.
 */
function useHostPremoves(
  sessionId: string,
  boards: SimulBoardView[],
  enabled: boolean,
  play: (board: SimulBoardView, move: MoveInput) => boolean,
) {
  const on = useSettings((s) => s.premoves) && enabled;
  // Turning premoves off (or the simul ending) forgets everything queued.
  const [stored, setQueued] = useQueuedPremove<Record<string, HostPremove>>(`${sessionId}:host`, on);
  const queued = stored ?? NO_HOST_PREMOVES;
  const [dropped, setDropped] = useState<{ seat: string; premove: HostPremove } | null>(null);
  const playRef = useRef(play);
  playRef.current = play;

  useEffect(() => {
    let left = queued;
    for (const board of boards) {
      const premove = queued[board.seat];
      if (!premove) continue;
      const decision = hostPremoveStep(board, premove);
      if (decision.kind === 'wait') continue;
      const { [board.seat]: _, ...rest } = left;
      left = rest;
      const played = decision.kind === 'play' && playRef.current(board, decision.move);
      if (!played) setDropped({ seat: board.seat, premove });
    }
    if (left !== queued) setQueued(left);
  }, [boards, queued, setQueued]);

  useEffect(() => {
    if (!dropped) return;
    const timer = window.setTimeout(() => setDropped(null), DROP_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [dropped]);

  return {
    has: (seat: string) => seat in queued,
    control:
      (board: SimulBoardView) =>
      (shownPlies: number): PremoveControl => ({
        color: on && board.outcome === null ? board.hostColor : null,
        current: queued[board.seat] ?? null,
        dropped: dropped?.seat === board.seat ? dropped.premove : null,
        set: (premove) =>
          setQueued((all) => {
            const { [board.seat]: _, ...rest } = all ?? NO_HOST_PREMOVES;
            return premove ? { ...rest, [board.seat]: { ...premove, after: shownPlies } } : rest;
          }),
      }),
  };
}

/** The host's screen: the current board big, every board as a mini, Next board and N to jump on. */
function HostView({ session, game, send, wide, clocks, frame }: GameViewProps<'simul'>) {
  const { t } = useLingui();
  const [picked, setCurrent] = usePickedBoard(session.id);
  const board = shownBoard(game, picked);
  const [autoJump, setAutoJump] = useAutoJump();
  const latest = useRef(game);
  latest.current = game;
  const current = board?.seat ?? null;
  const next = nextWaitingBoard(game.boards, current);
  const playing = session.status === 'active';
  const playShown = useRef<((move: MoveInput) => boolean) | null>(null);
  const premoves = useHostPremoves(session.id, game.boards, playing, (b, move) =>
    // The shown board plays it like a tap, so it shows at once and Auto next jumps on.
    b.seat === current ? (playShown.current?.(move) ?? false) : sendMove(send, b, move),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'n' && e.key !== 'N') return;
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]')))
        return;
      const seat = nextWaitingBoard(latest.current.boards, current);
      if (seat) setCurrent(seat);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, setCurrent]);

  if (!board) return null;
  const waiting = game.boards.filter((b) => b.seat !== current && waitsForHost(b)).length;
  const nextButton = playing && (
    <Tip label={t`Next board that waits for you (N)`}>
      <Button variant={next ? 'primary' : 'secondary'} className={ACTION_BUTTON} disabled={!next} onClick={() => next && setCurrent(next)}>
        <SkipForwardIcon /> {waiting > 0 ? <Trans>Next ({waiting})</Trans> : <Trans>Next</Trans>}
      </Button>
    </Tip>
  );
  const controls = playing && <BoardActions board={board} side="host" send={send} lead={nextButton} />;
  const byBoard = clocks === 'board';
  const title = (
    <span className="arcade-label text-sm text-accent">
      <BoardLabel number={board.number} />
    </span>
  );

  return (
    <BoardPlay
      sessionId={session.id}
      board={board}
      side="host"
      send={send}
      onMoved={() => {
        if (!autoJump) return;
        const seat = nextWaitingBoard(latest.current.boards, board.seat);
        if (seat) setCurrent(seat);
      }}
      hostPremove={premoves.control(board)}
      playRef={playShown}
    >
      {({ big, seat, rails }) =>
        wide
          ? frame({
              board: big,
              rails,
              top: byBoard && seat('top', 'bar'),
              bottom: byBoard && seat('bottom', 'bar'),
              left: (
                <>
                  <ScoreLine game={game} />
                  {playing && <AutoJumpSwitch on={autoJump} onChange={setAutoJump} />}
                  {title}
                  {!byBoard && (
                    <>
                      {seat('top')}
                      {seat('bottom')}
                    </>
                  )}
                </>
              ),
              side: (
                <Rail
                  boards={game.boards}
                  current={current}
                  side="host"
                  onSelect={setCurrent}
                  premoved={premoves.has}
                  className={railColumns(game.boards.length)}
                />
              ),
              controls,
            })
          : frame({
              board: big,
              rails,
              top: (
                <div className="flex flex-col gap-2">
                  <Rail boards={game.boards} current={current} side="host" onSelect={setCurrent} premoved={premoves.has} strip />
                  {seat('top', 'sm')}
                </div>
              ),
              bottom: (
                <div className="flex flex-col gap-2">
                  {seat('bottom', 'sm')}
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <ScoreLine game={game} small />
                    {playing && <AutoJumpSwitch on={autoJump} onChange={setAutoJump} short />}
                  </div>
                </div>
              ),
              controls,
            })
      }
    </BoardPlay>
  );
}

/** A friend's line about their own board once it's over, while the others play on, with its stored game. */
function YourBoardDone({ board }: { board: SimulBoardView }) {
  const { t } = useLingui();
  const outcome = boardOutcomeFor(board, false);
  const text = {
    win: msg`You won your board!`,
    loss: msg`The host won your board.`,
    draw: msg`Your board is a draw.`,
    off: msg`Your board was called off.`,
  };
  return (
    <Panel className="flex w-full flex-col gap-1 p-3">
      <span className="arcade-title text-lg leading-tight">{outcome ? t(text[outcome]) : ''}</span>
      <span className="text-sm text-muted-foreground">
        <Trans>The simul goes on until every board is over.</Trans>
      </span>
      {board.gameId && (
        <span className="flex flex-wrap gap-2 pt-1">
          <StoredGameLinks mode="simul" gameId={board.gameId} size="sm" />
        </span>
      )}
    </Panel>
  );
}

/** A friend's screen: their board as in a normal game, the other boards in a small rail on wide screens. */
function FriendView({ session, game, send, wide, clocks, frame }: GameViewProps<'simul'>) {
  const board = game.boards.find((b) => b.seat === game.yourBoard);
  const viewer = useMoveViewer(board?.moves.length ?? 0, { snapBack: true });
  useMoveKeys(viewer.current, viewer.last, viewer.select, !!board);
  if (!board) return null;
  const others = game.boards.filter((b) => b.seat !== board.seat);
  const playing = session.status === 'active';
  const moves = {
    sans: board.moves.map((m) => m.san),
    current: viewer.current,
    onSelect: viewer.select,
  };
  const controls = playing && (board.outcome ? <YourBoardDone board={board} /> : <BoardActions board={board} side="friend" send={send} />);
  const backToLive = viewer.viewing === null ? undefined : viewer.backToLive;
  const byBoard = clocks === 'board';

  return (
    <BoardPlay sessionId={session.id} board={board} side="friend" send={send} premoves={playing} viewing={viewer.viewing}>
      {({ big, seat, rails }) =>
        wide
          ? frame({
              board: big,
              rails,
              top: byBoard && seat('top', 'bar'),
              bottom: byBoard && seat('bottom', 'bar'),
              left: (
                <>
                  <ScoreLine game={game} />
                  {!byBoard && (
                    <>
                      {seat('top')}
                      {seat('bottom')}
                    </>
                  )}
                  <Panel className="flex min-h-0 flex-1 flex-col gap-1 p-2.5">
                    <span className="arcade-label px-1.5 pt-1 text-sm text-accent">
                      <Trans>Moves</Trans>
                    </span>
                    <MoveList {...moves} className="min-h-0 flex-1" />
                  </Panel>
                </>
              ),
              side: (
                <>
                  <span className="arcade-label text-sm text-muted-foreground">
                    <Trans>Other boards</Trans>
                  </span>
                  <Rail boards={others} current={null} side="friend" className={railColumns(others.length)} />
                </>
              ),
              controls,
              backToLive,
            })
          : frame({
              board: big,
              rails,
              top: seat('top', byBoard ? 'bar' : 'md'),
              bottom: (
                <div className="flex flex-col gap-2.5">
                  {seat('bottom', byBoard ? 'bar' : 'md')}
                  <MoveStrip {...moves} />
                </div>
              ),
              controls,
              backToLive,
            })
      }
    </BoardPlay>
  );
}

/** Spectators: every board in a grid; tap one to see it big with the others beside it. */
function SpectatorView({ session, game, send, wide, clocks, frame }: GameViewProps<'simul'>) {
  const [focus, setFocus] = usePickedBoard(session.id);
  const board = game.boards.find((b) => b.seat === focus);
  const back = (
    <ActionRow>
      <Button variant="secondary" className={ACTION_BUTTON} onClick={() => setFocus(null)}>
        <LayoutGridIcon /> <Trans>All boards</Trans>
      </Button>
    </ActionRow>
  );
  if (!board) {
    // The grid fills the board's square: names and clocks make each mini taller than wide, so two
    // rows of three fit where two rows of two would overflow.
    const cols = game.boards.length > 2 ? 'grid-cols-3' : 'grid-cols-2';
    return frame({
      board: <Rail boards={game.boards} current={null} side="host" onSelect={setFocus} className={cn('h-full content-center', cols)} />,
      left: wide && (
        <>
          <ScoreLine game={game} />
          <span className="text-sm text-muted-foreground">
            <Trans>Tap a board to watch it big.</Trans>
          </span>
        </>
      ),
      top: !wide && <ScoreLine game={game} className="justify-center" />,
    });
  }
  return (
    <BoardPlay sessionId={session.id} board={board} side={null} send={send}>
      {({ big, seat, rails }) =>
        wide
          ? frame({
              board: big,
              rails,
              controls: back,
              top: clocks === 'board' && seat('top', 'bar'),
              bottom: clocks === 'board' && seat('bottom', 'bar'),
              left: (
                <>
                  <ScoreLine game={game} />
                  <span className="arcade-label text-sm text-accent">
                    <BoardLabel number={board.number} />
                  </span>
                  {clocks !== 'board' && (
                    <>
                      {seat('top')}
                      {seat('bottom')}
                    </>
                  )}
                </>
              ),
              side: (
                <Rail
                  boards={game.boards}
                  current={board.seat}
                  side="host"
                  onSelect={setFocus}
                  className={railColumns(game.boards.length)}
                />
              ),
            })
          : frame({
              board: big,
              rails,
              controls: back,
              top: (
                <div className="flex flex-col gap-2">
                  <Rail boards={game.boards} current={board.seat} side="host" onSelect={setFocus} strip />
                  {seat('top', 'sm')}
                </div>
              ),
              bottom: (
                <div className="flex flex-col gap-2">
                  {seat('bottom', 'sm')}
                  <ScoreLine game={game} />
                </div>
              ),
            })
      }
    </BoardPlay>
  );
}

export function SimulGame(props: GameViewProps<'simul'>) {
  if (props.game.role === 'host') return <HostView {...props} />;
  if (props.game.role === 'friend') return <FriendView {...props} />;
  return <SpectatorView {...props} />;
}

/** PiP: one board (yours, the one picked on the full screen, or the first waiting for the host) with its two players and the score. */
export function SimulCompact({ session, game, send }: CompactViewProps<'simul'>) {
  const { t } = useLingui();
  const bottom = useBottomSide(game.role);
  const scoreLine = useScoreLine(game.score);
  const picked = useSimulBoards((s) => s.picked[session.id]);
  const board = shownBoard(game, game.role === 'friend' ? null : picked);
  // Premoves queued in the full view still play here: the host's on any board, a friend's on theirs.
  const playing = session.status === 'active';
  const hostPremoves = useHostPremoves(session.id, game.boards, playing && game.role === 'host', (b, move) => sendMove(send, b, move));
  const yours = game.role === 'friend' ? game.boards.find((b) => b.seat === game.yourBoard) : undefined;
  const friendPremove = usePremove({
    id: `${session.id}:${game.yourBoard}`,
    fen: yours?.fen ?? START_FEN,
    myColor: yours ? colorOf(yours, 'friend') : null,
    onMove: (move) => !!yours && sendMove(send, yours, move),
    enabled: playing && yours?.outcome === null,
  });
  // Before the early return: hooks run on every render. A missing board replays nothing.
  const { trays } = useCaptureTrays(board?.initialFen ?? START_FEN, board?.moves.map((m) => m.uci) ?? [], { source: board?.seat });
  if (!board) return null;
  const orientation = colorOf(board, bottom);
  const waiting = game.role === 'host' ? game.boards.filter(waitsForHost).length : 0;
  const premove =
    game.role === 'host' ? hostPremoves.control(board)(board.moves.length) : board.seat === game.yourBoard ? friendPremove : undefined;
  return (
    <GameFrame
      board={
        <Board8
          fen={board.fen}
          premove={premove}
          orientation={orientation}
          lastMove={board.lastMove}
          sounds={false}
          reserve={0}
          className="w-full rounded-xl p-0.5"
          overlay={<BoardEndMarks fen={board.fen} orientation={orientation} outcome={board.outcome} />}
        />
      }
      rails={railsFor(trays, orientation)}
      top={<BoardSeat board={board} side={otherSide(bottom)} size="sm" />}
      bottom={
        <>
          <BoardSeat board={board} side={bottom} size="sm" />
          <span className="flex flex-wrap items-center gap-1.5">
            <Chip>
              <BoardLabel number={board.number} />
            </Chip>
            {waiting > 0 && <Chip tint="primary">{t`${plural(waiting, { one: '# waiting', other: '# waiting' })}`}</Chip>}
            <CompactResult />
            <span className="text-xs font-bold whitespace-nowrap">{scoreLine}</span>
          </span>
        </>
      }
    />
  );
}
