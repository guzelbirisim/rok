import { Trans, useLingui } from '@lingui/react/macro';
import { type MoveInput, moveToUci, otherSide, replayMoves } from '@rok/rules';
import { bucket, COUNT_EDGES, DAILY_MAX_MOVES, type DailyAttemptView, type DailyLeaderboard, type DailyMoveResult } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { Chess } from 'chess.js';
import { Flag } from 'lucide-react';
import { type ComponentProps, type ReactNode, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useGameScreen } from '@/app/shell/chrome';
import { Board8 } from '@/boards/Board8';
import { FlipBoardButton } from '@/boards/BoardFlip';
import { GameFrame } from '@/boards/GameFrame';
import { usePremove } from '@/boards/usePremove';
import { levelStrength } from '@/lib/engine/levels';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { track } from '@/lib/telemetry';
import { useGameContext } from '@/lib/telemetry/context';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { InfoHint } from '@/ui/kit';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { StreakChip } from '@/ui/kit/StreakChip';
import { TurnCueEdge } from '@/ui/kit/TurnCue';
import { BoardEndMarks, ShowResultButton } from '../session/FinalMarks';
import { FinalPauseContext, useFinalPause } from '../session/finalPause';
import { isBoardReason } from '../session/finalPosition';
import { useTurnCue } from '../session/turnCue';
import { attemptOutcome, formatDuration, questTime } from './daily';
import { BotCard, GoalsPanel, PanelLabel, PartyChips, PartyPanel, PracticeChip } from './QuestParts';
import { NO_PARTY, partyCounts, partyRows } from './quest';
import { useNow } from './useNow';

/** Room for a column beside the board, and for columns on both sides. */
const WIDE = '(min-width: 1024px)';
const BOTH_SIDES = '(min-width: 1200px)';
/** Tall enough for a short party list under the move panels, and for the full one. */
const TALL = '(min-height: 700px)';
const TALLER = '(min-height: 860px)';
/** The computer answers within one request; a short pause lets the player see their own move land first. */
const MIN_REPLY_MS = 450;

interface Pending {
  fen: string;
  from: string;
  to: string;
  /** When the move was made: the timer stops there while the bot answers. */
  at: number;
}

interface Props {
  attempt: DailyAttemptView;
  flip: ComponentProps<typeof FlipBoardButton>;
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
export function DailyGame({ attempt: initial, flip, board, streak, onFinished, onSync }: Props) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const me = useSession((s) => s.user);
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const bothSides = useMediaQuery(BOTH_SIDES);
  const tall = useMediaQuery(TALL);
  const taller = useMediaQuery(TALLER);
  useGameScreen();
  const [attempt, setAttempt] = useState(initial);
  const [pending, setPending] = useState<Pending | null>(null);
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

  const steps = useMemo(() => replayMoves(attempt.initialFen, attempt.moves).steps, [attempt]);
  const thinking = pending !== null;
  const playing = attempt.status === 'playing';
  useGameContext({ phase: playing ? 'playing' : 'ended', plies: attempt.moves.length, startedAt: attempt.startedAt });
  // The quest has no player card: your side of the board lights up, and the chime comes only when you looked away.
  const cue = useTurnCue(playing && !thinking ? 'move' : null, { live: playing, busy: false });
  const timeMs = questTime({ timeMs: attempt.timeMs, playing, turnStarted, now, movedAt: pending?.at ?? null });
  const lastBotMove = attempt.moves.length >= 2 && attempt.moves.length % 2 === 0 ? steps.at(-1)?.san : undefined;
  const botLine = thinking ? t`Thinking...` : lastBotMove ? t`played ${lastBotMove}` : t(levelStrength(attempt.level));
  const rows = board ? partyRows(board, me?.id ?? null) : [];
  const { number, practice } = attempt;
  const runId = `${number}:${attempt.startedAt}`;
  const counts = board ? partyCounts(board, me?.id ?? null) : NO_PARTY;

  // A quest decided on the board (mate, stalemate) keeps its final position up for a moment before the result.
  const [ended, setEnded] = useState<DailyAttemptView | DailyMoveResult | null>(null);
  const { pausing, skip } = useFinalPause(runId, ended !== null);
  useEffect(() => {
    if (ended && !pausing) onFinished(ended);
  }, [ended, pausing, onFinished]);
  const outcome = useMemo(() => attemptOutcome(attempt), [attempt]);

  function finish(result: DailyAttemptView | DailyMoveResult) {
    setPending(null);
    setAttempt(result);
    setTurnStarted(Date.now());
    if (result.status === 'playing') {
      onSync();
      return;
    }
    // Counted when the server says it's over, so leaving during the final pause still reports it.
    if (!practice) track('quest_end', { result: result.status, moves: bucket(result.playerMoves, COUNT_EDGES) });
    if (result.termination && isBoardReason(result.termination)) setEnded(result);
    else onFinished(result);
  }

  function onMove(m: MoveInput): boolean {
    if (thinking || attempt.status !== 'playing') return false;
    const chess = new Chess(attempt.fen);
    chess.move(m);
    const sentAt = Date.now();
    setPending({ fen: chess.fen(), from: m.from, to: m.to, at: sentAt });
    move.mutate(
      { number, practice, uci: moveToUci(m), ply: attempt.moves.length },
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
      { number, practice },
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
  const orientation = flip.flipped ? otherSide(attempt.color) : attempt.color;
  const premove = usePremove({
    id: `daily:${runId}`,
    fen: shownFen,
    myColor: attempt.color,
    onMove,
    enabled: attempt.status === 'playing',
  });

  const board8 = (
    <FinalPauseContext value={pausing}>
      <Board8
        fen={shownFen}
        orientation={orientation}
        movable={thinking || !playing ? null : attempt.color}
        onMove={onMove}
        lastMove={pending ? { from: pending.from, to: pending.to } : lastMoveOf(attempt.moves)}
        premove={premove}
        reserve={compact ? 12 : 0}
        className={compact ? 'max-h-full w-auto' : 'w-full'}
        overlay={<BoardEndMarks fen={attempt.fen} orientation={orientation} outcome={outcome} />}
      />
    </FinalPauseContext>
  );
  const boardWithCue = (
    <div className="relative h-full w-full">
      {board8}
      <TurnCueEdge cue={cue} flipped={flip.flipped} />
    </div>
  );

  const giveUp = pausing ? (
    <ShowResultButton onClick={skip} />
  ) : (
    <ConfirmButton
      variant="quiet"
      className="w-full px-2"
      title={practice ? t`Give up this practice run?` : t`Give up today's quest?`}
      description={practice ? t`It doesn't count for anything.` : t`This is the run that counts. You can still practice it after.`}
      illustration="raisedHand"
      confirmLabel={t`Give up`}
      onConfirm={onResign}
      disabled={thinking || resign.isPending}
    >
      <Flag /> <Trans>Give up</Trans>
    </ConfirmButton>
  );
  const controls = wide ? (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">{giveUp}</div>
      <FlipBoardButton {...flip} />
    </div>
  ) : (
    giveUp
  );

  if (compact) {
    const time = formatDuration(timeMs);
    return (
      <div className="flex h-full items-center gap-3 p-2">
        <div className="h-full shrink-0">{board8}</div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            {practice ? (
              <PracticeChip />
            ) : (
              <>
                <span className="arcade-label truncate text-sm text-accent">
                  <Trans>Quest #{number}</Trans>
                </span>
                <StreakChip count={streak} className="h-7 border-2" />
              </>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <MovesCount used={attempt.playerMoves} />
            <FlipBoardButton {...flip} className="size-7" />
          </div>
          <MoveBudget used={attempt.playerMoves} />
          <span className={cn('truncate text-xs font-bold text-muted-foreground', cue && 'text-primary')}>
            {!playing ? <Trans>Game over</Trans> : thinking ? <Trans>Bot is thinking...</Trans> : <Trans>Your move</Trans>} · {time}
          </span>
        </div>
      </div>
    );
  }

  const maxMoves = DAILY_MAX_MOVES;
  const movesPanel = (
    <Panel className="flex flex-col gap-2 p-4">
      <PanelLabel className="text-muted-foreground">
        <Trans>Moves</Trans>
        <InfoHint title={t`Moves left`}>
          <Trans>You have {maxMoves} moves to checkmate the bot. Only your moves count.</Trans>
        </InfoHint>
      </PanelLabel>
      <MovesCount used={attempt.playerMoves} big />
      <MoveBudget used={attempt.playerMoves} />
    </Panel>
  );
  const botCard = <BotCard level={attempt.level} line={botLine} thinking={thinking} />;
  const timePanel = (
    <Panel className="flex flex-col gap-1 p-4">
      <PanelLabel className="text-muted-foreground">
        <Trans>Your time</Trans>
      </PanelLabel>
      <span className="font-display text-3xl tabular-nums">{formatDuration(timeMs)}</span>
    </Panel>
  );

  if (bothSides) {
    return (
      <GameFrame
        board={boardWithCue}
        left={
          <>
            {movesPanel}
            {practice ? <PracticePanel /> : <GoalsPanel />}
            {tall && rows.length > 0 && (
              <PartyPanel rows={rows} counts={counts} revealed={practice} max={taller ? 6 : 3} className="shrink-0" />
            )}
          </>
        }
        side={
          <>
            {botCard}
            {timePanel}
            {controls}
          </>
        }
      />
    );
  }
  if (wide) {
    // Discord's focused view (about 1030 wide): one column, panels merged so it fits 583px of height.
    return (
      <GameFrame
        board={boardWithCue}
        side={
          <>
            {botCard}
            <Panel className="flex flex-col gap-2 p-4">
              <div className="flex items-end justify-between gap-2">
                <MovesCount used={attempt.playerMoves} big />
                <span className="font-display text-2xl tabular-nums">{formatDuration(timeMs)}</span>
              </div>
              <MoveBudget used={attempt.playerMoves} />
              {practice && <PracticeChip />}
            </Panel>
            {controls}
          </>
        }
      />
    );
  }

  const botBar = (
    <div className="flex items-center gap-2">
      <RobotAvatar level={attempt.level} size="sm" thinking={thinking} className="size-8" />
      <span className="min-w-0 flex-1 truncate text-xs font-bold text-muted-foreground">{botLine}</span>
      <FlipBoardButton {...flip} className="size-8" />
    </div>
  );
  const playerBar = (
    <div className="flex flex-col gap-2">
      <MoveBudget used={attempt.playerMoves} />
      <div className="flex items-center justify-between gap-3">
        <PartyChips rows={rows} counts={counts} />
        {practice && <PracticeChip className="ml-auto" />}
      </div>
    </div>
  );
  return (
    <GameFrame
      board={boardWithCue}
      top={
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <Stat label={t`Moves`}>
              <MovesCount used={attempt.playerMoves} />
            </Stat>
            <Stat label={t`Time`}>
              <span className="font-display text-xl tabular-nums">{formatDuration(timeMs)}</span>
            </Stat>
          </div>
          {flip.flipped ? playerBar : botBar}
        </div>
      }
      bottom={flip.flipped ? botBar : playerBar}
      controls={controls}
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

/** How much of the move limit is used. */
function MoveBudget({ used }: { used: number }) {
  const { t } = useLingui();
  return (
    <Meter value={used} max={DAILY_MAX_MOVES} tint={used > DAILY_MAX_MOVES * 0.8 ? 'warning' : 'primary'} label={t`Moves used`} size="sm" />
  );
}

function PracticePanel() {
  return (
    <Panel className="flex flex-col items-start gap-2 p-4">
      <PracticeChip />
      <p className="text-sm font-semibold text-muted-foreground">
        <Trans>Practice doesn't count for stars, streaks or the board.</Trans>
      </p>
    </Panel>
  );
}
