import { aiLevel, type MoveInput, moveToUci, replayMoves } from '@rok/rules';
import { DAILY_MAX_MOVES, type DailyAttemptView, type DailyMoveResult } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { Chess } from 'chess.js';
import { Droplets, FlagIcon, Footprints } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useGameScreen } from '@/app/shell/chrome';
import { illustrations } from '@/assets/illustrations';
import { Board8 } from '@/boards/Board8';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { usePremove } from '@/boards/usePremove';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { LevelMeter, RobotAvatar } from '@/lib/engine/RobotAvatar';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useUser } from '@/stores/session';
import { Card } from '@/ui/card';
import { InfoHint } from '@/ui/kit';
import { Clock } from '@/ui/kit/Clock';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { PlayerCard } from '@/ui/kit/PlayerChip';
import { Progress } from '@/ui/progress';
import { formatDuration } from './daily';
import { useNow } from './useNow';

/** Wide enough for the move list beside the board. */
const WIDE = '(min-width: 1024px)';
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
  const wide = useMediaQuery(WIDE);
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
      reserve={compact ? 12 : 0}
      className={compact ? 'max-h-full w-auto rounded-xl p-0.5' : 'w-full'}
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
    <GameFrame
      board={board}
      top={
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
      }
      bottom={
        <PlayerCard
          user={user}
          color={attempt.color}
          active={!thinking}
          subtitle={thinking ? undefined : 'Your move'}
          // Counts up (time spent), so it's driven here and only styled by the kit Clock.
          clock={<Clock ms={timeMs} lowMs={0} size="sm" className={thinking ? undefined : 'bg-primary text-primary-foreground'} />}
          className="py-1.5"
        />
      }
      controls={
        <div className="flex h-12 w-full items-center gap-3">
          <MoveCounter used={attempt.playerMoves} max={DAILY_MAX_MOVES} />
          <ConfirmButton
            size="sm"
            variant="secondary"
            title="Give up today's quest?"
            description="It counts as your one try for the day."
            illustration="raisedHand"
            confirmLabel="Resign"
            onConfirm={onResign}
            disabled={thinking || resign.isPending}
          >
            <FlagIcon /> Resign
          </ConfirmButton>
        </div>
      }
      side={
        wide && (
          <>
            <Card className="shrink-0 gap-2 p-4">
              <span className="font-display text-xl">Daily #{attempt.number}</span>
              <span className="text-sm text-muted-foreground">
                Win before move 60. The computer gives up when it's crushed two turns in a row.
              </span>
            </Card>
            <Card className="min-h-0 gap-0 p-1">
              <MoveList
                sans={sans}
                current={sans.length - 1}
                blackFirst={attempt.initialFen.split(' ')[1] === 'b'}
                firstMoveNumber={Number(attempt.initialFen.split(' ')[5]) || 1}
                className="min-h-0"
              />
            </Card>
            <EngineCredit />
          </>
        )
      }
    />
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
