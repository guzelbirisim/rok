import { aiLevel, type MoveInput, moveToUci, replayMoves } from '@rok/rules';
import { DAILY_MAX_MOVES, type DailyAttemptView, type DailyLeaderboard, type DailyMoveResult, starsOnTrack } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { Chess } from 'chess.js';
import { Flag } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useGameScreen } from '@/app/shell/chrome';
import { Board8 } from '@/boards/Board8';
import { GameFrame } from '@/boards/GameFrame';
import { usePremove } from '@/boards/usePremove';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { InfoHint } from '@/ui/kit';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { StreakChip } from '@/ui/kit/StreakChip';
import { BoardEndMarks, ShowResultButton } from '../session/FinalMarks';
import { FinalPauseContext, useFinalPause } from '../session/finalPause';
import { isBoardReason } from '../session/finalPosition';
import { attemptOutcome, formatDuration } from './daily';
import { BotCard, MoveBudget, PanelLabel, PartyChips, PartyPanel } from './QuestParts';
import { GREAT_MOVE_DROP, partyRows, starsOnTrackText } from './quest';
import { useNow } from './useNow';

/** Room for a column beside the board, and for columns on both sides. */
const WIDE = '(min-width: 1024px)';
const BOTH_SIDES = '(min-width: 1200px)';
/** Tall enough for the party list under the move panels. */
const TALL = '(min-height: 700px)';
/** The computer answers within one request; a short pause lets the player see their own move land first. */
const MIN_REPLY_MS = 450;
/** How long the "Great move!" sticker stays. */
const STICKER_MS = 1600;

interface Pending {
  fen: string;
  from: string;
  to: string;
}

interface Props {
  attempt: DailyAttemptView;
  /** Today's board, for the party hints. */
  board: DailyLeaderboard | undefined;
  streak: number;
  /** The attempt ended (won, lost, drawn, resigned or out of moves). */
  onFinished: (attempt: DailyAttemptView | DailyMoveResult) => void;
  /** The server's state changed (our move landed, or another tab moved); reload it. */
  onSync: () => void;
}

function lastMoveOf(moves: readonly string[]): { from: string; to: string } | null {
  const uci = moves[moves.length - 1];
  return uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null;
}

/** Canvas 03, 28 and 25: playing the quest. Your move goes to the server, which answers with the bot's reply. */
export function DailyGame({ attempt: initial, board, streak, onFinished, onSync }: Props) {
  const trpc = useTRPC();
  const me = useSession((s) => s.user);
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const bothSides = useMediaQuery(BOTH_SIDES);
  const tall = useMediaQuery(TALL);
  useGameScreen();
  const [attempt, setAttempt] = useState(initial);
  const [pending, setPending] = useState<Pending | null>(null);
  const [sticker, setSticker] = useState(0);
  const move = useMutation(trpc.daily.move.mutationOptions());
  const resign = useMutation(trpc.daily.resign.mutationOptions());
  const now = useNow();
  // The player's clock runs from when the board came back to them.
  const [turnStarted, setTurnStarted] = useState(Date.now);
  // A refetched attempt that is further along than ours (another tab played) replaces ours.
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    if (!pending && initial.moves.length > attempt.moves.length) setAttempt(initial);
  }
  useEffect(() => {
    if (!sticker) return;
    const id = window.setTimeout(() => setSticker(0), STICKER_MS);
    return () => clearTimeout(id);
  }, [sticker]);

  const steps = useMemo(() => replayMoves(attempt.initialFen, attempt.moves).steps, [attempt]);
  const thinking = pending !== null;
  const level = aiLevel(attempt.level);
  const playing = attempt.status === 'playing';
  const timeMs = attempt.timeMs + (thinking || !playing ? 0 : Math.max(0, now - turnStarted));
  const track = starsOnTrack(attempt.playerMoves);
  const lastBotMove = attempt.moves.length >= 2 && attempt.moves.length % 2 === 0 ? steps.at(-1)?.san : undefined;
  const botLine = thinking ? 'Thinking...' : lastBotMove ? `played ${lastBotMove}` : level.strength;
  const rows = board ? partyRows(board, me?.id ?? null) : [];

  // A quest decided on the board (mate, stalemate) keeps its final position up for a moment before the result.
  const [ended, setEnded] = useState<DailyAttemptView | DailyMoveResult | null>(null);
  const { pausing, skip } = useFinalPause(String(attempt.number), ended !== null);
  useEffect(() => {
    if (ended && !pausing) onFinished(ended);
  }, [ended, pausing, onFinished]);
  const outcome = useMemo(() => attemptOutcome(attempt), [attempt]);

  function finish(result: DailyAttemptView | DailyMoveResult) {
    setPending(null);
    if (attempt.botHealth - result.botHealth >= GREAT_MOVE_DROP && result.status === 'playing') setSticker(Date.now());
    setAttempt(result);
    setTurnStarted(Date.now());
    if (result.status === 'playing') onSync();
    else if (result.termination && isBoardReason(result.termination)) setEnded(result);
    else onFinished(result);
  }

  function onMove(m: MoveInput): boolean {
    if (thinking || attempt.status !== 'playing') return false;
    const chess = new Chess(attempt.fen);
    chess.move(m);
    setPending({ fen: chess.fen(), from: m.from, to: m.to });
    const sentAt = Date.now();
    move.mutate(
      { number: attempt.number, uci: moveToUci(m), ply: attempt.moves.length },
      {
        onSuccess: (result) => {
          window.setTimeout(() => finish(result), Math.max(0, MIN_REPLY_MS - (Date.now() - sentAt)));
        },
        onError: (err) => {
          setPending(null);
          toast.error(errorMessage(err));
          if (err instanceof TRPCClientError && err.data?.code === 'CONFLICT') onSync();
        },
      },
    );
    return true;
  }

  function onResign() {
    resign.mutate(
      { number: attempt.number },
      {
        onSuccess: finish,
        onError: (err) => {
          toast.error(errorMessage(err));
          if (err instanceof TRPCClientError && err.data?.code === 'CONFLICT') onSync();
        },
      },
    );
  }

  const shownFen = pending?.fen ?? attempt.fen;
  const premove = usePremove({ fen: shownFen, myColor: attempt.color, onMove, enabled: attempt.status === 'playing' });

  const board8 = (
    <FinalPauseContext value={pausing}>
      <Board8
        fen={shownFen}
        orientation={attempt.color}
        movable={thinking || !playing ? null : attempt.color}
        onMove={onMove}
        lastMove={pending ? { from: pending.from, to: pending.to } : lastMoveOf(attempt.moves)}
        premove={premove}
        reserve={compact ? 12 : 0}
        className={compact ? 'max-h-full w-auto' : 'w-full'}
        overlay={<BoardEndMarks fen={attempt.fen} orientation={attempt.color} outcome={outcome} />}
      />
    </FinalPauseContext>
  );
  const boardWithSticker = (
    <div className="relative h-full w-full">
      {board8}
      {sticker > 0 && (
        <span
          key={sticker}
          role="status"
          className="absolute -top-3 right-2 z-10 rotate-6 animate-title-slam rounded-[12px] border-3 border-ink bg-accent px-3 py-1 font-display text-lg text-ink shadow-[0_4px_0_var(--ink)]"
        >
          Great move!
        </span>
      )}
    </div>
  );

  const giveUp = pausing ? (
    <ShowResultButton onClick={skip} />
  ) : (
    <ConfirmButton
      variant="quiet"
      className="w-full"
      title="Give up today's quest?"
      description="It counts as your one try for the day."
      illustration="raisedHand"
      confirmLabel="Give up"
      onConfirm={onResign}
      disabled={thinking || resign.isPending}
    >
      <Flag /> Give up
    </ConfirmButton>
  );

  if (compact) {
    return (
      <div className="flex h-full items-center gap-3 p-2">
        <div className="h-full shrink-0">{board8}</div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="arcade-label truncate text-sm text-accent">Quest #{attempt.number}</span>
            <StreakChip count={streak} className="h-7 border-2" />
          </div>
          <MovesCount used={attempt.playerMoves} />
          <MoveBudget used={attempt.playerMoves} className="h-3.5" />
          <Stars value={track.stars} size="sm" />
          <span className="truncate text-xs font-bold text-muted-foreground">
            {!playing ? 'Game over' : thinking ? 'Bot is thinking...' : 'Your move'} · {formatDuration(timeMs)}
          </span>
        </div>
      </div>
    );
  }

  const movesPanel = (
    <Panel className="flex flex-col gap-2 p-4">
      <PanelLabel className="text-muted-foreground">
        Moves
        <InfoHint title="Moves left">
          You have {DAILY_MAX_MOVES} moves to win. Only your moves count. The yellow lines show where a star is lost.
        </InfoHint>
      </PanelLabel>
      <MovesCount used={attempt.playerMoves} big />
      <MoveBudget used={attempt.playerMoves} />
    </Panel>
  );
  const starsPanel = (
    <Panel className="flex flex-col gap-2 p-4">
      <PanelLabel className="text-muted-foreground">Stars on track</PanelLabel>
      <Stars value={track.stars} size="md" />
      <span className="text-xs font-bold text-muted-foreground">{starsOnTrackText(track)}</span>
    </Panel>
  );
  const botCard = <BotCard level={attempt.level} levelName={level.name} line={botLine} health={attempt.botHealth} thinking={thinking} />;
  const timePanel = (
    <Panel className="flex flex-col gap-1 p-4">
      <PanelLabel className="text-muted-foreground">Your time</PanelLabel>
      <span className="font-display text-3xl tabular-nums">{formatDuration(timeMs)}</span>
    </Panel>
  );

  if (bothSides) {
    return (
      <GameFrame
        board={boardWithSticker}
        left={
          <>
            {movesPanel}
            {starsPanel}
            {tall && rows.length > 0 && <PartyPanel rows={rows} revealed={false} className="min-h-0" />}
          </>
        }
        side={
          <>
            {botCard}
            {timePanel}
            {giveUp}
          </>
        }
      />
    );
  }
  if (wide) {
    // Discord's focused view (about 1030 wide): one column, panels merged so it fits 583px of height.
    return (
      <GameFrame
        board={boardWithSticker}
        side={
          <>
            {botCard}
            <Panel className="flex flex-col gap-2 p-4">
              <div className="flex items-end justify-between gap-2">
                <MovesCount used={attempt.playerMoves} big />
                <span className="font-display text-2xl tabular-nums">{formatDuration(timeMs)}</span>
              </div>
              <MoveBudget used={attempt.playerMoves} />
              <div className="flex items-center gap-2">
                <Stars value={track.stars} size="sm" />
                <span className="truncate text-xs font-bold text-muted-foreground">{starsOnTrackText(track)}</span>
              </div>
            </Panel>
            {giveUp}
          </>
        }
      />
    );
  }

  return (
    <GameFrame
      board={boardWithSticker}
      top={
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Moves">
              <MovesCount used={attempt.playerMoves} />
            </Stat>
            <Stat label="Stars">
              <Stars value={track.stars} size="sm" />
            </Stat>
            <Stat label="Time">
              <span className="font-display text-xl tabular-nums">{formatDuration(timeMs)}</span>
            </Stat>
          </div>
          <div className="flex items-center gap-2">
            <RobotAvatar level={attempt.level} size="sm" thinking={thinking} className="size-8" />
            <Meter value={attempt.botHealth} tint="pink" label="Bot health" size="sm" />
            <span className="max-w-24 shrink-0 truncate text-xs font-bold text-muted-foreground">{botLine}</span>
          </div>
        </div>
      }
      bottom={
        <div className="flex flex-col gap-2">
          <MoveBudget used={attempt.playerMoves} className="h-4" />
          <PartyChips rows={rows} />
        </div>
      }
      controls={giveUp}
    />
  );
}

function MovesCount({ used, big = false }: { used: number; big?: boolean }) {
  return (
    <span className={cn('font-display leading-none tabular-nums', big ? 'text-5xl' : 'text-xl')}>
      {used}
      <span className={cn('text-muted-foreground', big ? 'text-2xl' : 'text-sm')}>/{DAILY_MAX_MOVES}</span>
    </span>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Panel className="flex min-w-0 flex-col gap-1 px-3 py-2">
      <span className="arcade-label text-[11px] text-muted-foreground">{label}</span>
      {children}
    </Panel>
  );
}
