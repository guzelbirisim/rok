import { aiLevel, levelSearch, type MoveInput, moveToUci, pickMove, replayMoves, START_FEN, sideOf, uciToMove } from '@rok/rules';
import type { PublicUser } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import { BookOpen, FlagIcon, Lightbulb, LogIn, PlayCircle, RotateCcw, Settings2, Sparkles, Undo2 } from 'lucide-react';
import { motion } from 'motion/react';
import { type Dispatch, type SetStateAction, useEffect, useMemo, useRef, useState } from 'react';
import { illustrations } from '@/assets/illustrations';
import { type Arrow, Board8 } from '@/boards/Board8';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { usePremove } from '@/boards/usePremove';
import { isDiscord } from '@/lib/discord';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { isAbortError } from '@/lib/engine/engine';
import { LevelMeter, RobotAvatar } from '@/lib/engine/RobotAvatar';
import { useEngine } from '@/lib/engine/useEngine';
import { type Opening, useOpening } from '@/lib/openings/openings';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { Celebration } from '@/ui/kit/Celebration';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Illustration } from '@/ui/kit/Illustration';
import { PlayerCard } from '@/ui/kit/PlayerChip';
import { Tip } from '@/ui/tooltip';
import { type ComputerGame, gamePgn, markSaved, outcomeOf, resigned, takebackMoves, withMove } from './game';

const HINT_COLOR = 'rgb(255 210 63 / 0.9)';
const HINT_SEARCH = { depth: 14, movetime: 1000 };
/** Wide enough for the status and moves beside the board. */
const WIDE = '(min-width: 1024px)';

interface Props {
  game: ComputerGame;
  setGame: Dispatch<SetStateAction<ComputerGame | null>>;
  /** Back to the level picker. */
  onSetup: () => void;
  /** Same settings, fresh game. */
  onRematch: () => void;
}

const DRAW_REASONS: Record<string, string> = {
  stalemate: 'Stalemate',
  insufficient: 'Not enough pieces to mate',
  threefold: 'Same position three times',
  'fifty-move': '50 moves without a capture',
};

function useComputerGame({ game, setGame }: Pick<Props, 'game' | 'setGame'>) {
  const { engine, status, error, retry } = useEngine();
  const level = aiLevel(game.level);
  const { steps, chess } = useMemo(() => replayMoves(START_FEN, game.moves), [game.moves]);
  const fen = chess.fen();
  const myTurn = !game.end && sideOf(chess.turn()) === game.color;
  const engineToMove = !game.end && !myTurn && status === 'ready';
  const [searchError, setSearchError] = useState<string | null>(null);
  // A hint belongs to the exact position it was computed for (FEN), not just the move number.
  const [hint, setHint] = useState<{ fen: string; uci: string; san: string } | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const hintAbort = useRef<AbortController | null>(null);
  // When it became the player's turn, for move times.
  const turnStarted = useRef(performance.now());

  // biome-ignore lint/correctness/useExhaustiveDependencies: the clock restarts whenever the position changes
  useEffect(() => {
    turnStarted.current = performance.now();
  }, [game.moves]);

  // The computer's move: search, pick (randomly on low levels), then play after a short pause.
  useEffect(() => {
    if (!engineToMove) return;
    const searched = game.moves;
    const ctrl = new AbortController();
    let timer: number | undefined;
    const started = performance.now();
    engine
      .search({ ...levelSearch(level, START_FEN, searched), signal: ctrl.signal })
      .then((res) => {
        const uci = pickMove(res, level);
        if (!uci) return;
        // Instant replies feel robotic; wait a varied, human-ish moment.
        const pause = 350 + Math.random() * 650 - (performance.now() - started);
        timer = window.setTimeout(
          () => setGame((g) => (g && g.moves === searched ? withMove(g, uci, Math.round(performance.now() - started)) : g)),
          Math.max(0, pause),
        );
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) setSearchError(errorMessage(err));
      });
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [engineToMove, game.moves, engine, level, setGame]);

  useEffect(() => () => hintAbort.current?.abort(), []);

  function stopHint() {
    hintAbort.current?.abort();
    hintAbort.current = null;
    setHintBusy(false);
  }

  function onMove(move: MoveInput): boolean {
    if (!myTurn) return false;
    stopHint();
    const ms = Math.round(performance.now() - turnStarted.current);
    setGame((g) => g && withMove(g, moveToUci(move), ms));
    return true;
  }

  async function showHint() {
    stopHint();
    const ctrl = new AbortController();
    hintAbort.current = ctrl;
    setHintBusy(true);
    try {
      const res = await engine.search({ fen: START_FEN, moves: game.moves, ...HINT_SEARCH, signal: ctrl.signal });
      if (!res.bestmove) return;
      const san = new Chess(fen).move(uciToMove(res.bestmove)).san;
      setHint({ fen, uci: res.bestmove, san });
      setGame((g) => g && { ...g, hintsUsed: g.hintsUsed + 1 });
    } catch (err) {
      if (!isAbortError(err)) setSearchError(errorMessage(err));
    } finally {
      if (hintAbort.current === ctrl) {
        hintAbort.current = null;
        setHintBusy(false);
      }
    }
  }

  function takeback() {
    stopHint();
    setHint(null);
    setGame((g) => {
      const moves = g && takebackMoves(g);
      return g && moves ? { ...g, moves, moveTimes: g.moveTimes.slice(0, moves.length), takebacksUsed: g.takebacksUsed + 1 } : g;
    });
  }

  function resign() {
    stopHint();
    setGame((g) => g && resigned(g));
  }

  function retryEngine() {
    setSearchError(null);
    retry();
  }

  const activeHint = hint && hint.fen === fen && myTurn ? hint : null;
  return {
    level,
    steps,
    fen,
    myTurn,
    thinking: engineToMove,
    engineStatus: status,
    engineProblem: status === 'error' ? error : searchError,
    retryEngine,
    activeHint,
    hintBusy,
    showHint,
    takeback,
    resign,
    onMove,
    canTakeback: game.takebacks && !game.end && takebackMoves(game) !== null,
  };
}

/** Saves the finished game once for signed-in players, so it gets a replay and a review. */
function useSaveFinished(game: ComputerGame, setGame: Props['setGame'], user: PublicUser | null) {
  const trpc = useTRPC();
  const save = useMutation({
    ...trpc.games.save.mutationOptions(),
    // Hook-level, so it runs even if the player left this screen meanwhile: the stored game learns
    // its server id and a return visit doesn't save it again (the server also dedupes by clientId).
    onSuccess: ({ id }, input) => {
      if (!input.clientId) return;
      markSaved(input.clientId, id);
      setGame((g) => (g && g.id === input.clientId ? { ...g, savedId: id } : g));
    },
  });
  // One request per finished game: StrictMode runs effects twice, and a failure waits for "Try again".
  const started = useRef(false);
  const { end } = game;
  const { mutate } = save;
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the save after "Try again"
  useEffect(() => {
    if (!end || game.savedId || !user || game.moves.length === 0 || started.current) return;
    started.current = true;
    const side = (c: ComputerGame['color']) =>
      c === game.color ? ({ kind: 'me' } as const) : ({ kind: 'ai', level: game.level } as const);
    mutate({
      origin: 'computer',
      pgn: gamePgn(game, user.name, `Computer (level ${game.level})`),
      white: side('white'),
      black: side('black'),
      termination: end.termination,
      moveTimes: game.moveTimes,
      clientId: game.id,
    });
  }, [end, game, user, mutate, attempt]);

  return {
    saving: save.isPending,
    error: save.isError ? errorMessage(save.error) : null,
    retry: () => {
      started.current = false;
      save.reset();
      setAttempt((a) => a + 1);
    },
  };
}

export function ComputerGameView({ game, setGame, onSetup, onRematch }: Props) {
  const user = useSession((s) => s.user);
  const signIn = useSession((s) => s.signIn);
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const g = useComputerGame({ game, setGame });
  const premove = usePremove({ fen: g.fen, myColor: game.color, onMove: g.onMove, enabled: !game.end });
  const save = useSaveFinished(game, setGame, user);
  const fens = useMemo(() => [START_FEN, ...g.steps.map((s) => s.fen)], [g.steps]);
  const opening = useOpening(fens);
  const last = g.steps[g.steps.length - 1];
  const outcome = outcomeOf(game);

  // Celebrate only a win that happens now, not one restored from an earlier visit.
  const [celebrate, setCelebrate] = useState(false);
  const wasOver = useRef(game.end !== null);
  useEffect(() => {
    if (game.end && !wasOver.current) {
      if (outcome === 'win') setCelebrate(true);
      else playSound(outcome === 'draw' ? 'notify' : 'lose');
    }
    wasOver.current = game.end !== null;
  }, [game.end, outcome]);

  const arrows: Arrow[] = g.activeHint
    ? [{ startSquare: g.activeHint.uci.slice(0, 2), endSquare: g.activeHint.uci.slice(2, 4), color: HINT_COLOR }]
    : [];
  const board = (
    <Board8
      fen={g.fen}
      orientation={game.color}
      movable={game.end ? null : game.color}
      onMove={g.onMove}
      lastMove={last ?? null}
      arrows={arrows}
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
          <RobotAvatar level={game.level} size="sm" thinking={g.thinking} />
          <span className="font-display text-lg leading-tight font-semibold">
            {outcome === 'win'
              ? 'You won!'
              : outcome === 'loss'
                ? 'Computer won'
                : outcome === 'draw'
                  ? 'Draw'
                  : g.myTurn
                    ? 'Your move'
                    : 'Thinking...'}
          </span>
          <span className="truncate text-sm text-muted-foreground">{g.level.name}</span>
        </div>
      </div>
    );
  }

  const me = user ?? { name: 'You', avatarUrl: '' };
  const controls = !game.end && (
    <>
      {game.hints && (
        <Tip label="Show the best move">
          <Button
            size="sm"
            variant="warning"
            onClick={() => void g.showHint()}
            disabled={!g.myTurn || g.hintBusy || g.engineStatus !== 'ready'}
          >
            <Lightbulb /> {g.hintBusy ? 'Hmm...' : 'Hint'}
          </Button>
        </Tip>
      )}
      {game.takebacks && (
        <Tip label="Undo your last move">
          <Button size="sm" variant="secondary" onClick={g.takeback} disabled={!g.canTakeback}>
            <Undo2 /> Undo
          </Button>
        </Tip>
      )}
      <ConfirmButton
        size="sm"
        variant="secondary"
        title="Resign?"
        description="The computer wins this one."
        illustration="raisedHand"
        confirmLabel="Resign"
        onConfirm={g.resign}
      >
        <FlagIcon /> Resign
      </ConfirmButton>
    </>
  );
  const info = (
    <>
      {game.end ? (
        <ResultCard
          game={game}
          saving={save.saving}
          saveError={save.error}
          onRetrySave={save.retry}
          signedOut={!user}
          onSignIn={() => signIn()}
          onRematch={onRematch}
          onSetup={onSetup}
        />
      ) : (
        <StatusCard
          thinking={g.thinking}
          loading={g.engineStatus === 'loading'}
          problem={g.engineProblem}
          onRetry={g.retryEngine}
          hint={g.activeHint?.san ?? null}
          opening={opening}
        />
      )}
      <Card className={wide ? 'min-h-0 gap-0 p-1' : 'gap-0 p-1'}>
        <MoveList sans={g.steps.map((s) => s.san)} current={g.steps.length - 1} className={wide ? 'min-h-0' : 'max-h-72'} />
      </Card>
      {(game.hintsUsed > 0 || game.takebacksUsed > 0) && (
        <p className="flex shrink-0 gap-3 px-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Lightbulb className="size-4 text-candy-yellow" /> {game.hintsUsed}
          </span>
          <span className="inline-flex items-center gap-1">
            <Undo2 className="size-4 text-candy-sky" /> {game.takebacksUsed}
          </span>
        </p>
      )}
      {!game.end && (
        <Button variant="ghost" size="sm" className="shrink-0 self-start" onClick={onSetup}>
          <Settings2 /> Change level
        </Button>
      )}
      <EngineCredit />
    </>
  );
  return (
    <div className="flex flex-col gap-4">
      <GameFrame
        board={board}
        top={
          <PlayerCard
            user={{ name: 'Computer', avatarUrl: illustrations.robot }}
            color={game.color === 'white' ? 'black' : 'white'}
            active={g.thinking}
            subtitle={g.thinking ? <ThinkingDots /> : `${g.level.name} · ${g.level.strength}`}
            clock={<LevelMeter level={game.level} className="pr-1" />}
            className="py-1.5"
          />
        }
        bottom={
          <PlayerCard user={me} color={game.color} active={g.myTurn} subtitle={g.myTurn ? 'Your move' : undefined} className="py-1.5" />
        }
        controls={controls}
        side={wide && info}
      />
      {/* Narrow screens keep the board filling the window; the status and moves sit below it. */}
      {!wide && <aside className="flex min-w-0 flex-col gap-4">{info}</aside>}

      <Celebration
        show={celebrate}
        title="You beat the computer!"
        subtitle={`${g.level.name} didn't stand a chance.`}
        onDismiss={() => setCelebrate(false)}
        actions={
          <>
            {game.savedId && (
              <Button asChild>
                <Link to="/games/$id/review" params={{ id: game.savedId }}>
                  <Sparkles /> Review
                </Link>
              </Button>
            )}
            <Button variant="secondary" onClick={() => setCelebrate(false)}>
              Nice!
            </Button>
          </>
        }
      />
    </div>
  );
}

function ThinkingDots() {
  return (
    <span className="inline-flex items-center gap-1">
      Thinking
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="inline-block size-1.5 rounded-full bg-current"
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 0.6, repeat: Number.POSITIVE_INFINITY, delay: i * 0.12 }}
        />
      ))}
    </span>
  );
}

function StatusCard({
  thinking,
  loading,
  problem,
  onRetry,
  hint,
  opening,
}: {
  thinking: boolean;
  loading: boolean;
  problem: string | null;
  onRetry: () => void;
  hint: string | null;
  opening: Opening | null;
}) {
  return (
    <Card className="gap-3 p-4">
      {problem ? (
        <div className="flex items-center gap-3">
          <Illustration name="dizzyFace" className="size-10" />
          <span className="min-w-0 flex-1 text-sm">{problem}</span>
          <Button size="sm" variant="secondary" onClick={onRetry}>
            <RotateCcw /> Retry
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <Illustration name={loading ? 'hourglass' : thinking ? 'brain' : 'chessPawn'} className="size-10" float={thinking} />
          <span className="font-display text-xl font-semibold">
            {loading ? 'Waking the robot...' : thinking ? 'Thinking...' : 'Your move'}
          </span>
        </div>
      )}
      {hint && (
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="flex items-center gap-2 rounded-2xl bg-candy-yellow/15 px-3 py-2 font-semibold text-candy-yellow"
        >
          <Lightbulb className="size-5" /> Try {hint}
        </motion.div>
      )}
      {opening && (
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <BookOpen className="size-4 shrink-0 text-[#c69c6d]" />
          <span className="truncate">
            <span className="font-semibold text-foreground">{opening.name}</span> {opening.eco}
          </span>
        </span>
      )}
    </Card>
  );
}

function ResultCard({
  game,
  saving,
  saveError,
  onRetrySave,
  signedOut,
  onSignIn,
  onRematch,
  onSetup,
}: {
  game: ComputerGame;
  saving: boolean;
  saveError: string | null;
  onRetrySave: () => void;
  signedOut: boolean;
  onSignIn: () => void;
  onRematch: () => void;
  onSetup: () => void;
}) {
  const outcome = outcomeOf(game);
  const end = game.end!;
  const title = outcome === 'win' ? 'You won!' : outcome === 'draw' ? "It's a draw" : 'The computer won';
  const reason =
    end.termination === 'resign'
      ? 'You resigned. Next time!'
      : end.termination === 'checkmate'
        ? outcome === 'win'
          ? 'Checkmate!'
          : 'Checkmate. Shake it off!'
        : (DRAW_REASONS[end.termination] ?? '');
  return (
    <motion.div
      initial={{ scale: 0.92, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
    >
      <Card className="items-center gap-3 p-5 text-center">
        <Illustration name={outcome === 'win' ? 'trophy' : outcome === 'draw' ? 'handshake' : 'dizzyFace'} className="size-20" float />
        <div className="flex flex-col">
          <h2 className="font-display text-2xl font-semibold">{title}</h2>
          <span className="text-muted-foreground">{reason}</span>
        </div>
        {game.savedId ? (
          <div className="grid w-full grid-cols-2 gap-2">
            <Button asChild>
              <Link to="/games/$id/review" params={{ id: game.savedId }}>
                <Sparkles /> Review
              </Link>
            </Button>
            <Button variant="secondary" asChild>
              <Link to="/games/$id" params={{ id: game.savedId }}>
                <PlayCircle /> Replay
              </Link>
            </Button>
          </div>
        ) : saving ? (
          <span className="text-sm text-muted-foreground">Saving your game...</span>
        ) : saveError ? (
          <div className="flex items-center gap-2 rounded-2xl bg-destructive/15 py-1 pr-1 pl-3 text-left">
            <span className="min-w-0 flex-1 text-sm">Couldn't save: {saveError}</span>
            <Button size="sm" variant="secondary" onClick={onRetrySave}>
              <RotateCcw /> Try again
            </Button>
          </div>
        ) : signedOut && game.moves.length > 0 && !isDiscord ? (
          <Button variant="discord" onClick={onSignIn}>
            <LogIn /> Sign in to save it
          </Button>
        ) : null}
        <div className="grid w-full grid-cols-2 gap-2">
          <Button variant="accent" onClick={onRematch}>
            <RotateCcw /> Again
          </Button>
          <Button variant="secondary" onClick={onSetup}>
            <Settings2 /> New level
          </Button>
        </div>
      </Card>
    </motion.div>
  );
}
