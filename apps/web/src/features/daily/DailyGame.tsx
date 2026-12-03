import { aiLevel, type MoveInput, moveToUci, replayMoves } from '@chessdc/rules';
import { DAILY_MAX_MOVES, type DailyAttemptView, type DailyMoveResult } from '@chessdc/shared';
import { useMutation } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { Chess } from 'chess.js';
import { Droplets, FlagIcon, Footprints, Timer } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { illustrations } from '@/assets/illustrations';
import { Board8 } from '@/boards/Board8';
import { MoveList } from '@/boards/MoveList';
import { usePremove } from '@/boards/usePremove';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { LevelMeter, RobotAvatar } from '@/lib/engine/RobotAvatar';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useUser } from '@/stores/session';
import { Card } from '@/ui/card';
import { InfoHint } from '@/ui/kit';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { PlayerCard } from '@/ui/kit/PlayerChip';
import { Progress } from '@/ui/progress';
import { formatDuration } from './daily';
import { useNow } from './useNow';

/** Two player rows, the counter row and gaps around the board. */
const BOARD_RESERVE = 290;
/** The computer answers within one request; a short pause lets the player see their own move land first. */
const MIN_REPLY_MS = 450;

interface Pending {
  fen: string;
  from: string;
  to: string;
}

interface Props {
  attempt: DailyAttemptView;
  /** The attempt ended (won, lost, drawn, resigned or out of moves). */
  onFinished: (attempt: DailyAttemptView) => void;
  /** The server's state changed (our move landed, or another tab moved); reload it. */
  onSync: () => void;
}

function lastMoveOf(moves: readonly string[]): { from: string; to: string } | null {
  const uci = moves[moves.length - 1];
  return uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null;
}

/** Playing the daily: your move goes to the server, which answers with the computer's reply. */
export function DailyGame({ attempt: initial, onFinished, onSync }: Props) {
  const trpc = useTRPC();
  const user = useUser();
  const compact = useIsCompact();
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

  const sans = useMemo(() => replayMoves(attempt.initialFen, attempt.moves).steps.map((s) => s.san), [attempt]);
  const thinking = pending !== null;
  const level = aiLevel(attempt.level);
  const timeMs = attempt.timeMs + (thinking ? 0 : Math.max(0, now - turnStarted));

  function finish(result: DailyAttemptView | DailyMoveResult) {
    setPending(null);
    setAttempt(result);
    setTurnStarted(Date.now());
    if (result.status !== 'playing') onFinished(result);
    else onSync();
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

  const board = (
    <Board8
      fen={shownFen}
      orientation={attempt.color}
      movable={thinking ? null : attempt.color}
      onMove={onMove}
      lastMove={pending ? { from: pending.from, to: pending.to } : lastMoveOf(attempt.moves)}
      premove={premove}
      reserve={compact ? 12 : BOARD_RESERVE}
      className={compact ? 'max-h-full w-auto rounded-xl p-0.5' : undefined}
    />
  );

  if (compact) {
    return (
      <div className="flex h-full items-center gap-3 p-1">
        <div className="h-full shrink-0">{board}</div>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <span className="font-display text-lg leading-none font-semibold">Daily #{attempt.number}</span>
          <RobotAvatar level={attempt.level} size="sm" thinking={thinking} />
          <span className="font-display font-semibold tabular-nums">
            {attempt.playerMoves}/{DAILY_MAX_MOVES} · {formatDuration(timeMs)}
          </span>
          <span className="text-sm text-muted-foreground">{thinking ? 'Thinking...' : 'Your move'}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <section className="flex min-w-0 flex-col gap-2">
        <PlayerCard
          user={{ name: level.name, avatarUrl: illustrations.robot }}
          color={attempt.color === 'white' ? 'black' : 'white'}
          active={thinking}
          subtitle={thinking ? 'Thinking...' : `Computer level ${attempt.level}`}
          clock={
            <span className="flex items-center gap-2">
              <Sweating turns={attempt.computerLosingTurns} />
              <LevelMeter level={attempt.level} className="pr-1" />
            </span>
          }
          className="py-1.5"
        />
        {board}
        <PlayerCard
          user={user}
          color={attempt.color}
          active={!thinking}
          subtitle={thinking ? undefined : 'Your move'}
          clock={
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface-3 px-2.5 py-1 font-display text-lg font-semibold tabular-nums">
              <Timer className="size-4.5 text-candy-sky" /> {formatDuration(timeMs)}
            </span>
          }
          className="py-1.5"
        />
        <div className="flex h-12 items-center gap-3">
          <MoveCounter used={attempt.playerMoves} max={DAILY_MAX_MOVES} />
          <ConfirmButton
            size="sm"
            variant="secondary"
            title="Give up today's challenge?"
            description="It counts as your one try for the day."
            illustration="raisedHand"
            confirmLabel="Resign"
            onConfirm={onResign}
            disabled={thinking || resign.isPending}
          >
            <FlagIcon /> Resign
          </ConfirmButton>
        </div>
      </section>

      <aside className="flex min-w-0 flex-col gap-4">
        <Card className="gap-2 p-4">
          <span className="font-display text-xl font-semibold">Daily #{attempt.number}</span>
          <span className="text-sm text-muted-foreground">
            Win before move 60. The computer gives up when it's crushed two turns in a row.
          </span>
        </Card>
        <Card className="gap-0 p-1">
          <MoveList
            sans={sans}
            current={sans.length - 1}
            blackFirst={attempt.initialFen.split(' ')[1] === 'b'}
            firstMoveNumber={Number(attempt.initialFen.split(' ')[5]) || 1}
            className="max-h-72"
          />
        </Card>
        <EngineCredit />
      </aside>
    </div>
  );
}

function MoveCounter({ used, max }: { used: number; max: number }) {
  const left = max - used;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <Footprints className={cn('size-5 shrink-0', left <= 10 ? 'text-candy-coral' : 'text-candy-sky')} aria-hidden />
      <Progress value={(used / max) * 100} indicatorClassName={left <= 10 ? 'bg-candy-coral' : 'bg-candy-sky'} className="flex-1" />
      <span className="font-display font-semibold tabular-nums">
        {used}/{max}
      </span>
      <InfoHint title="Moves left">You have {max} moves to win. Only your moves count. Not winning by then counts as a loss.</InfoHint>
    </div>
  );
}

/** The computer starts to sweat once it judges itself lost; one more such turn and it resigns. */
function Sweating({ turns }: { turns: number }) {
  return (
    <AnimatePresence>
      {turns > 0 && (
        <motion.span
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0, opacity: 0 }}
          className="inline-flex items-center gap-1"
        >
          <span className="inline-flex items-center gap-1 rounded-full bg-candy-sky/20 px-2 py-0.5 font-display text-xs font-semibold text-candy-sky">
            <Droplets className="size-3.5" /> Sweating
          </span>
          <InfoHint title="The computer is sweating">
            It thinks it is clearly lost. If it still thinks so after your next move, it gives up and you win.
          </InfoHint>
        </motion.span>
      )}
    </AnimatePresence>
  );
}
