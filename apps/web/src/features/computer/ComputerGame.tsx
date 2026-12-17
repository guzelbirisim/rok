import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  aiLevel,
  detectMotifs,
  levelSearch,
  type MotifHit,
  type MoveInput,
  moveToUci,
  otherSide,
  pickMove,
  replayMoves,
  START_FEN,
  scoreValue,
  sideOf,
  uciToMove,
} from '@rok/rules';
import type { PublicUser } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import {
  BookOpen,
  Equal,
  FlagIcon,
  Lightbulb,
  LogIn,
  MoreHorizontal,
  PlayCircle,
  RotateCcw,
  Settings2,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useGameScreen } from '@/app/shell/chrome';
import { type Arrow, Board8 } from '@/boards/Board8';
import { FlipBoardButton, useLocalFlip } from '@/boards/BoardFlip';
import { railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { useMoveKeys } from '@/boards/moveKeys';
import { useMoveViewer } from '@/boards/moveViewer';
import { usePremove } from '@/boards/usePremove';
import { isDiscord } from '@/lib/discord';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { isAbortError } from '@/lib/engine/engine';
import { levelName } from '@/lib/engine/levels';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { useEngine } from '@/lib/engine/useEngine';
import { type Opening, useOpening } from '@/lib/openings/openings';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/ui/drawer';
import { InfoHint, Term } from '@/ui/kit';
import { useCelebration } from '@/ui/kit/Celebration';
import { Clock } from '@/ui/kit/Clock';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Illustration } from '@/ui/kit/Illustration';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { PlayerCard } from '@/ui/kit/PlayerChip';
import { TurnCueEdge } from '@/ui/kit/TurnCue';
import { Tip } from '@/ui/tooltip';
import { FirstWinInvite, useFirstWin } from '../community/CommunityInvite';
import { BackToLive } from '../modes/shared/GameActions';
import { motifText } from '../review/explainText';
import { BoardEndMarks, ShowResultButton } from '../session/FinalMarks';
import { FinalPauseContext, useFinalPause } from '../session/finalPause';
import { isBoardReason } from '../session/finalPosition';
import { useTurnCue } from '../session/turnCue';
import { botAcceptsDraw, botLine, whosBetter } from './bot';
import {
  agreedDraw,
  type ClockTimes,
  type ComputerGame,
  clockTimes,
  continueAfterEnd,
  flagged,
  gamePgn,
  markSaved,
  outcomeOf,
  resigned,
  sideToMove,
  takebackMoves,
  withMove,
} from './game';

const HINT_COLOR = 'rgb(60 224 255 / 0.9)';
const HINT_SEARCH = { depth: 14, movetime: 1000 };
/** A quick full-strength look at your position for the "Who's better" bar. */
const EVAL_SEARCH = { depth: 10, movetime: 400 };
/** Wide enough for the hint, buttons and moves beside the board. */
const WIDE = '(min-width: 1024px)';
/** Wide enough for the bot's panels on the left too, without shrinking the board. */
const BOTH_SIDES = '(min-width: 1200px)';

interface Props {
  game: ComputerGame;
  setGame: Dispatch<SetStateAction<ComputerGame | null>>;
  /** Back to the bot picker. */
  onSetup: () => void;
  /** Same settings, fresh game. */
  onRematch: () => void;
}

const DRAW_REASONS: Record<string, MessageDescriptor> = {
  stalemate: msg`Stalemate`,
  insufficient: msg`Not enough pieces to mate`,
  threefold: msg`Same position three times`,
  'fifty-move': msg`50 moves without a capture`,
  agreement: msg`You agreed to a draw`,
};

interface Hint {
  fen: string;
  uci: string;
  san: string;
  /** Why the move is good, when a pattern is recognised. */
  motif: MotifHit | null;
}

/** The hint as a sentence: why the move is good when a pattern is recognised, otherwise just the move. */
function hintLine(i18n: I18n, hint: Hint): string {
  if (hint.motif) return motifText(i18n, hint.motif);
  const san = hint.san;
  return i18n._(msg`Try ${san}.`);
}

function useComputerGame({ game, setGame }: Pick<Props, 'game' | 'setGame'>) {
  const { t } = useLingui();
  const { engine, status, error, retry } = useEngine();
  const level = aiLevel(game.level);
  const { steps, chess } = useMemo(() => replayMoves(START_FEN, game.moves), [game.moves]);
  const fen = chess.fen();
  const myTurn = !game.end && sideOf(chess.turn()) === game.color;
  const engineToMove = !game.end && !myTurn && status === 'ready';
  const [searchError, setSearchError] = useState<string | null>(null);
  // A hint belongs to the exact position it was computed for (FEN), not just the move number.
  const [hint, setHint] = useState<Hint | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const hintAbort = useRef<AbortController | null>(null);
  // Your view of the position, for "Who's better". Kept until the next one is ready, so the bar doesn't jump to even.
  const [evaluation, setEvaluation] = useState<{ fen: string; cp: number } | null>(null);
  // When the current turn began, for move times and the clocks.
  const turnStarted = useRef(performance.now());
  // Keep the same time anchor when a flip or PiP remounts a running clock.
  const clocks = useMemo(() => {
    const times = clockTimes({ clock: game.clock, moveTimes: game.moveTimes });
    return times && { ...times, since: Date.now() };
  }, [game.clock, game.moveTimes]);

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
          () => setGame((g) => (g && g.moves === searched && !g.end ? withMove(g, uci, Math.round(performance.now() - started)) : g)),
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

  // Evaluate your position while you think. A hint request or your move cancels it.
  useEffect(() => {
    if (!myTurn || status !== 'ready' || hintBusy) return;
    const ctrl = new AbortController();
    engine
      .search({ fen: START_FEN, moves: game.moves, ...EVAL_SEARCH, signal: ctrl.signal })
      .then((res) => {
        const line = res.lines[0];
        if (line) setEvaluation({ fen, cp: scoreValue(line.score) });
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) setSearchError(errorMessage(err));
      });
    return () => ctrl.abort();
  }, [myTurn, status, hintBusy, engine, game.moves, fen]);

  // Flag: whoever is to move loses when their clock runs out.
  useEffect(() => {
    if (!clocks || game.end) return;
    const side = sideToMove(game.moves);
    const left = clocks[side] - (performance.now() - turnStarted.current);
    const timer = window.setTimeout(
      () => setGame((g) => (g && g.moves === game.moves && !g.end ? flagged(g, side) : g)),
      Math.max(0, left),
    );
    return () => clearTimeout(timer);
  }, [clocks, game.end, game.moves, setGame]);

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
    setGame((g) => (g && !g.end ? withMove(g, moveToUci(move), ms) : g));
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
      const motif = detectMotifs(fen, res.bestmove)[0];
      setHint({ fen, uci: res.bestmove, san, motif: motif ?? null });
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

  const evalCp = evaluation?.cp ?? null;
  function offerDraw() {
    if (!myTurn) return;
    if (botAcceptsDraw(evaluation?.fen === fen ? evalCp : null, game.moves.length)) {
      stopHint();
      setGame((g) => (g && !g.end ? agreedDraw(g) : g));
    } else {
      const name = t(levelName(game.level));
      toast(t`${name} wants to play on.`);
    }
  }

  function retryEngine() {
    setSearchError(null);
    retry();
  }

  const activeHint = hint && hint.fen === fen && myTurn ? hint : null;
  return {
    steps,
    fen,
    myTurn,
    clocks,
    evalCp,
    thinking: engineToMove,
    engineStatus: status,
    engineProblem: status === 'error' ? error : searchError,
    retryEngine,
    activeHint,
    hintBusy,
    showHint,
    takeback,
    resign,
    offerDraw,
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
      assists: { hints: game.hintsUsed, takebacks: game.takebacksUsed },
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
  const { t, i18n } = useLingui();
  const user = useSession((s) => s.user);
  const signIn = useSession((s) => s.signIn);
  const compact = useIsCompact();
  // Full width for the panels on both sides of the board; phones drop the tab bar like other games.
  useGameScreen();
  const wide = useMediaQuery(WIDE);
  const both = useMediaQuery(BOTH_SIDES);
  const g = useComputerGame({ game, setGame });
  // The bot answers in a moment, so the chime only comes when you looked away.
  const cue = useTurnCue(g.myTurn ? 'move' : null, { live: !game.end, busy: false });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const viewer = useMoveViewer(g.steps.length, { snapBack: true });
  const { viewing } = viewer;
  useMoveKeys(viewer.current, viewer.last, viewer.select);
  const live = viewing === null;
  const premove = usePremove({ id: `computer:${game.id}`, fen: g.fen, myColor: game.color, onMove: g.onMove, enabled: live && !game.end });
  const save = useSaveFinished(game, setGame, user);
  const fens = useMemo(() => [START_FEN, ...g.steps.map((s) => s.fen)], [g.steps]);
  const opening = useOpening(fens);
  const last = g.steps[g.steps.length - 1];
  const outcome = outcomeOf(game);
  const flip = useLocalFlip();
  const botColor = otherSide(game.color);
  const orientation = flip.flipped ? botColor : game.color;
  const toMove = sideToMove(game.moves);
  const captures = useCaptureTrays(START_FEN, game.moves, { shownPly: viewing });
  const myTray = captures.trays[game.color];
  const botTray = captures.trays[botColor];

  // Pause on the final position and celebrate only for an ending that happens now, not one restored from an earlier visit.
  const [restored] = useState(() => (game.end ? game.id : null));
  const endedHere = game.end !== null && restored !== game.id;
  const { pausing, skip } = useFinalPause(game.id, endedHere && isBoardReason(game.end?.termination ?? ''));
  const showEnd = endedHere && !pausing;
  const firstWin = useFirstWin(endedHere && outcome === 'win' && game.savedId !== null);
  useCelebration(showEnd && outcome === 'win');
  useEffect(() => {
    if (showEnd && outcome !== 'win') playSound(outcome === 'draw' ? 'draw' : 'lose');
  }, [showEnd, outcome]);

  const speech = useMemo(() => {
    const prev = fens[fens.length - 2];
    const captured = last?.captured && prev ? (new Chess(prev).get(last.to as never)?.type ?? 'p') : null;
    return botLine({ steps: g.steps, color: game.color, outcome, captured });
  }, [fens, last, g.steps, game.color, outcome]);
  const speechText = t(speech);
  const hint = live ? g.activeHint : null;
  const hintText = hint && hintLine(i18n, hint);
  const arrows: Arrow[] = hint ? [{ startSquare: hint.uci.slice(0, 2), endSquare: hint.uci.slice(2, 4), color: HINT_COLOR }] : [];
  const backToLive = !live && <BackToLive active={!game.end} onClick={viewer.backToLive} />;
  const board = (
    <Board8
      fen={live ? g.fen : fens[viewing + 1]!}
      orientation={orientation}
      movable={live && !game.end ? game.color : null}
      onMove={live ? g.onMove : undefined}
      lastMove={(live ? last : g.steps[viewing]) ?? null}
      flights={captures.flights}
      arrows={arrows}
      premove={live ? premove : undefined}
      reserve={compact ? 12 : 0}
      className={compact ? 'max-h-full w-auto rounded-xl p-0.5' : 'w-full'}
      overlay={live ? <BoardEndMarks fen={g.fen} orientation={orientation} outcome={game.end} /> : undefined}
    />
  );
  const clockFor = (side: keyof ClockTimes) =>
    g.clocks ? (
      <Clock ms={g.clocks[side]} since={g.clocks.since} running={!game.end && toMove === side} yours={side === game.color} size="sm" />
    ) : undefined;

  if (compact) {
    return (
      <FinalPauseContext value={pausing}>
        <div className="flex h-full items-center gap-3 p-1">
          <div className="h-full shrink-0">{board}</div>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
            <div className="flex w-full items-center justify-between gap-2">
              <RobotAvatar level={game.level} size="sm" thinking={g.thinking} />
              <FlipBoardButton {...flip} />
            </div>
            {backToLive || (
              <span className={cn('font-display text-lg leading-tight', cue && 'text-primary')}>
                {pausing ? null : outcome === 'win' ? (
                  <Trans>You won!</Trans>
                ) : outcome === 'loss' ? (
                  <Trans>Bot won</Trans>
                ) : outcome === 'draw' ? (
                  <Trans context="game result">Draw</Trans>
                ) : g.myTurn ? (
                  <Trans>Your move</Trans>
                ) : (
                  <Trans>Thinking...</Trans>
                )}
              </span>
            )}
            {clockFor(game.color)}
            <span className="truncate text-sm text-muted-foreground">{t(levelName(game.level))}</span>
            {(myTray.lead > 0 || botTray.lead > 0) && (
              <span className="arcade-label text-xs">{myTray.lead > 0 ? t`You +${myTray.lead}` : t`Bot +${botTray.lead}`}</span>
            )}
          </div>
        </div>
      </FinalPauseContext>
    );
  }

  const me = user ?? { name: t`You`, avatarUrl: '' };
  const myCard = <PlayerCard user={me} color={game.color} active={g.myTurn} cue={cue} clock={clockFor(game.color)} className="py-1.5" />;
  const controls =
    backToLive ||
    (!game.end && (
      <ControlButtons
        game={game}
        hintBusy={g.hintBusy}
        canHint={g.myTurn && !g.hintBusy && g.engineStatus === 'ready'}
        canTakeback={g.canTakeback}
        canDraw={g.myTurn}
        onHint={() => void g.showHint()}
        onTakeback={g.takeback}
        onDraw={g.offerDraw}
        onResign={g.resign}
        wide={wide}
      />
    ));
  // After the end: keep playing from before your last move, as a new game (this one stays saved as it ended).
  const continueGame =
    live && game.end && !pausing && takebackMoves(game)
      ? () => setGame((cur) => (cur?.end ? (continueAfterEnd(cur) ?? cur) : cur))
      : undefined;
  const result =
    live &&
    game.end &&
    (pausing ? (
      <ShowResultButton onClick={skip} />
    ) : (
      <ResultCard
        game={game}
        saving={save.saving}
        saveError={save.error}
        onRetrySave={save.retry}
        signedOut={!user}
        onSignIn={() => signIn()}
        onRematch={onRematch}
        onSetup={onSetup}
        // Phones show it in the button row under the card instead, where the in-game one was.
        onTakeback={wide ? continueGame : undefined}
        compact={!wide}
        firstWin={firstWin}
      />
    ));
  // Nothing needs the engine once the game is over, so its loading banner would only take room from the board.
  const problem = !game.end && (g.engineProblem || g.engineStatus === 'loading') && (
    <EngineStatus loading={g.engineStatus === 'loading'} problem={g.engineProblem} onRetry={g.retryEngine} />
  );
  const hintPanel = live && game.hints && !game.end && (
    <HintPanel hint={hintText} busy={g.hintBusy} used={game.hintsUsed} takebacks={game.takebacksUsed} />
  );
  const moves = (
    // Wide: fills the column's spare height, but never shrinks below the opening and a couple of moves (a
    // shorter screen scrolls the column instead of drawing the opening over the panel above).
    <Panel className={cn('flex flex-col gap-1 p-1.5', wide && 'min-h-28 flex-1')}>
      <div className="flex items-center justify-between gap-1">
        <OpeningLine opening={opening} />
        {wide && <FlipBoardButton {...flip} className="ml-auto" />}
      </div>
      <MoveList
        sans={g.steps.map((s) => s.san)}
        current={viewer.current}
        onSelect={(index) => {
          viewer.select(index);
          setDrawerOpen(false);
        }}
        className={wide ? 'min-h-0' : 'max-h-56'}
      />
    </Panel>
  );
  const changeLevel = !game.end && (
    <Button variant="quiet" size="sm" className="shrink-0 self-start" onClick={onSetup}>
      <Settings2 /> <Trans>Change bot</Trans>
    </Button>
  );

  const botRow = (compactSpeech: boolean) => (
    <BotRow
      game={game}
      thinking={g.thinking}
      speech={speechText}
      clock={clockFor(botColor)}
      botColor={botColor}
      compactSpeech={compactSpeech}
    />
  );
  const extras = (
    <>
      {!game.end && <WhosBetter cp={g.evalCp} />}
      {moves}
      {changeLevel}
      <EngineCredit />
    </>
  );
  // Wide and untimed: keep your card in the side column if there is one, otherwise the rail stands for you.
  const myCardBeside = wide && !g.clocks;
  const botBar = !both && botRow(true);
  const myBar = !myCardBeside && myCard;
  const top = flip.flipped ? myBar : botBar;

  return (
    <FinalPauseContext value={pausing}>
      <div className="flex flex-col gap-4">
        <GameFrame
          board={
            <div className="relative size-full">
              {board}
              {live && <TurnCueEdge cue={cue} flipped={flip.flipped} />}
            </div>
          }
          rails={railsFor(captures.trays, orientation)}
          top={
            wide ? (
              top
            ) : (
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">{top}</div>
                <FlipBoardButton {...flip} />
              </div>
            )
          }
          bottom={flip.flipped ? botBar : myBar}
          // Phones: everything stays on one screen. The hint reason sits over the buttons; the rest opens in a sheet.
          controls={
            wide ? undefined : (
              <div className="flex w-full flex-col items-center gap-3">
                {problem}
                {result}
                {hint && (
                  <p className="w-full rounded-[12px] bg-muted px-3 py-1.5 text-sm font-bold">
                    <Lightbulb className="mr-1 inline size-4 text-accent" />
                    {hintText}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3">
                  {controls}
                  {!wide && continueGame && (
                    <Button size="sm" variant="secondary" onClick={continueGame}>
                      <Undo2 /> <Trans>Take back</Trans>
                    </Button>
                  )}
                  <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
                    <DrawerTrigger asChild>
                      <Button size="sm" variant="secondary" aria-label={t`Moves and more`}>
                        <MoreHorizontal /> <Trans>More</Trans>
                      </Button>
                    </DrawerTrigger>
                    <DrawerContent>
                      <DrawerHeader>
                        <DrawerTitle>
                          <Trans>Moves and more</Trans>
                        </DrawerTitle>
                      </DrawerHeader>
                      <div className="flex flex-col gap-3 px-4 pb-6">
                        {hintPanel}
                        {extras}
                      </div>
                    </DrawerContent>
                  </Drawer>
                </div>
              </div>
            )
          }
          left={
            both && (
              <>
                {myCardBeside && flip.flipped && myCard}
                {botRow(false)}
                <SpeechBubble text={speechText} />
                {!game.end && <WhosBetter cp={g.evalCp} />}
                {myCardBeside && !flip.flipped && myCard}
              </>
            )
          }
          side={
            wide && (
              <>
                {problem}
                {result || hintPanel}
                {controls}
                {both ? (
                  <>
                    {moves}
                    {changeLevel}
                    <EngineCredit />
                  </>
                ) : (
                  extras
                )}
              </>
            )
          }
        />
      </div>
    </FinalPauseContext>
  );
}

/** The bot's card: face, name, color and level; while it thinks the face wiggles. */
function BotRow({
  game,
  thinking,
  speech,
  clock,
  botColor,
  compactSpeech = false,
}: {
  game: ComputerGame;
  thinking: boolean;
  speech: string;
  clock?: ReactNode;
  botColor: 'white' | 'black';
  /** Phones: the bot's line goes under its name instead of in a bubble. */
  compactSpeech?: boolean;
}) {
  const { t } = useLingui();
  const level = game.level;
  return (
    <div
      data-active={thinking || undefined}
      className="arcade-panel flex min-w-0 items-center gap-3 px-3 py-2 transition-[box-shadow] data-active:shadow-[0_6px_0_var(--ink),0_0_0_3px_var(--primary)]"
    >
      <RobotAvatar level={game.level} size={compactSpeech ? 'sm' : 'md'} thinking={thinking} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="arcade-label truncate text-base">{t(levelName(level))}</span>
        <span className="truncate text-xs font-bold text-muted-foreground">
          {thinking ? (
            <ThinkingDots />
          ) : compactSpeech ? (
            speech
          ) : botColor === 'white' ? (
            <Trans>White · level {level}</Trans>
          ) : (
            <Trans>Black · level {level}</Trans>
          )}
        </span>
      </div>
      {clock}
    </div>
  );
}

function SpeechBubble({ text }: { text: string }) {
  return (
    <Panel className="relative px-4 py-3">
      {/* The tail points up at the bot's card. */}
      <span aria-hidden className="absolute -top-[9px] left-8 size-4 rotate-45 border-t-3 border-l-3 border-ink bg-card" />
      <motion.p key={text} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="relative font-bold" aria-live="polite">
        "{text}"
      </motion.p>
    </Panel>
  );
}

function WhosBetter({ cp }: { cp: number | null }) {
  const { t } = useLingui();
  const { pct, caption } = whosBetter(cp);
  return (
    <Panel className="flex flex-col gap-2 px-4 py-3">
      <span className="flex items-center gap-1.5">
        <span className="arcade-label text-xs text-muted-foreground">
          <Trans>Who's better</Trans>
        </span>
        <InfoHint title={t`Who's better`}>
          <Trans>
            The computer's quick <Term id="eval">evaluation</Term> of the position. More green means better for you. It's a guess, not a
            promise!
          </Trans>
        </InfoHint>
      </span>
      <Meter value={pct} label={t`Who's better: more is better for you`} />
      <span className="text-xs font-bold text-muted-foreground">{t(caption)}</span>
    </Panel>
  );
}

function HintPanel({ hint, busy, used, takebacks }: { hint: string | null; busy: boolean; used: number; takebacks: number }) {
  const { t } = useLingui();
  const hints = t`${plural(used, { one: '# hint used this game', other: '# hints used this game' })}`;
  const undos = t`${plural(takebacks, { one: '# takeback', other: '# takebacks' })}`;
  return (
    <Panel className="flex flex-col gap-1.5 px-4 py-3">
      <span className="arcade-label flex items-center gap-1.5 text-xs text-accent">
        <Lightbulb className="size-4" /> <Trans>Hint</Trans>
      </span>
      {hint ? (
        <motion.p initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="font-bold">
          {hint}
        </motion.p>
      ) : (
        <p className="font-bold text-muted-foreground">
          {busy ? <Trans>Looking for a good move...</Trans> : <Trans>Stuck? Tap Hint for an arrow.</Trans>}
        </p>
      )}
      <span className="text-xs font-bold text-muted-foreground">
        {hints}
        {takebacks > 0 && ` · ${undos}`}
      </span>
    </Panel>
  );
}

function ControlButtons({
  game,
  hintBusy,
  canHint,
  canTakeback,
  canDraw,
  onHint,
  onTakeback,
  onDraw,
  onResign,
  wide,
}: {
  game: ComputerGame;
  hintBusy: boolean;
  canHint: boolean;
  canTakeback: boolean;
  canDraw: boolean;
  onHint: () => void;
  onTakeback: () => void;
  onDraw: () => void;
  onResign: () => void;
  wide: boolean;
}) {
  const { t } = useLingui();
  const size = wide ? 'md' : 'sm';
  // Two columns leave long words (French "Abandonner") little room: the icon moves above the label, and labels
  // wrap, instead of spilling out of the button.
  const fit = wide
    ? 'h-auto min-h-11 flex-wrap gap-x-1 gap-y-0.5 whitespace-normal px-1.5 py-1.5 text-balance text-center leading-tight'
    : undefined;
  return (
    <div className={cn(wide ? 'grid grid-cols-2 gap-x-2.5 gap-y-3' : 'contents')}>
      {game.hints && (
        <Tip label={t`Show the best move`}>
          <Button size={size} className={fit} variant="accent" onClick={onHint} disabled={!canHint}>
            <Lightbulb /> {hintBusy ? <Trans>Hmm...</Trans> : <Trans>Hint</Trans>}
          </Button>
        </Tip>
      )}
      {game.takebacks && (
        <Tip label={t`Undo your last move`}>
          <Button size={size} className={fit} variant="secondary" onClick={onTakeback} disabled={!canTakeback}>
            <Undo2 /> <Trans>Take back</Trans>
          </Button>
        </Tip>
      )}
      <Tip label={t`Offer a draw`}>
        <Button size={size} className={fit} variant="secondary" onClick={onDraw} disabled={!canDraw}>
          <Equal /> <Trans context="offer a draw">Draw</Trans>
        </Button>
      </Tip>
      <ConfirmButton
        size={size}
        variant="secondary"
        className={cn('text-warning', fit)}
        title={t`Resign?`}
        description={t`The bot wins this one.`}
        illustration="raisedHand"
        confirmLabel={t`Resign`}
        onConfirm={onResign}
      >
        <FlagIcon /> <Trans>Resign</Trans>
      </ConfirmButton>
    </div>
  );
}

function ThinkingDots() {
  return (
    <span className="inline-flex items-center gap-1">
      <Trans>Thinking</Trans>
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

function OpeningLine({ opening }: { opening: Opening | null }) {
  if (!opening) return null;
  return (
    <span className="flex min-w-0 items-center gap-2 px-2 pt-1 text-xs text-muted-foreground">
      <BookOpen className="size-4 shrink-0 text-accent" />
      <span className="truncate">
        <span className="font-bold text-foreground">{opening.name}</span> {opening.eco}
      </span>
    </span>
  );
}

function EngineStatus({ loading, problem, onRetry }: { loading: boolean; problem: string | null; onRetry: () => void }) {
  return (
    <Panel className="flex items-center gap-3 px-4 py-3">
      {problem ? (
        <>
          <Illustration name="dizzyFace" className="size-9" />
          <span className="min-w-0 flex-1 text-sm font-semibold">{problem}</span>
          <Button size="sm" variant="secondary" onClick={onRetry}>
            <RotateCcw /> <Trans>Retry</Trans>
          </Button>
        </>
      ) : (
        loading && (
          <>
            <Illustration name="hourglass" className="size-9" float />
            <span className="font-bold">
              <Trans>Waking the bot...</Trans>
            </span>
          </>
        )
      )}
    </Panel>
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
  onTakeback,
  compact,
  firstWin,
}: {
  game: ComputerGame;
  saving: boolean;
  saveError: string | null;
  onRetrySave: () => void;
  signedOut: boolean;
  onSignIn: () => void;
  onRematch: () => void;
  onSetup: () => void;
  /** Keeps playing from before the player's last move, as a new game; missing when there is nothing to take back. */
  onTakeback?: () => void;
  /** Phones: a shorter card, so the board keeps its size. */
  compact: boolean;
  /** A first win ever, won just now: the Rok server invite goes under the buttons. */
  firstWin: boolean;
}) {
  const { t } = useLingui();
  const outcome = outcomeOf(game);
  const reduced = useReducedMotion();
  const end = game.end!;
  const title = outcome === 'win' ? t`You won!` : outcome === 'draw' ? t`It's a draw` : t`The bot won`;
  const drawReason = DRAW_REASONS[end.termination];
  const reason =
    end.termination === 'resign'
      ? t`You resigned. Next time!`
      : end.termination === 'timeout'
        ? outcome === 'win'
          ? t`The bot ran out of time.`
          : outcome === 'draw'
            ? t`Out of time, but nobody had enough pieces left to mate.`
            : t`You ran out of time.`
        : end.termination === 'checkmate'
          ? outcome === 'win'
            ? t`Checkmate!`
            : t`Checkmate. Shake it off!`
          : drawReason
            ? t(drawReason)
            : '';
  return (
    <motion.div
      initial={reduced ? false : { scale: 0.92, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
    >
      <Panel
        glow={outcome === 'win' ? 'primary' : undefined}
        className={cn('flex flex-col items-center text-center', compact ? 'gap-2 p-3' : 'gap-3 p-4')}
      >
        {/* Phones: the illustration sits beside the title so the card leaves the board its height. */}
        <div className={cn('flex items-center', compact ? 'gap-3 text-left' : 'flex-col gap-3')}>
          <Illustration
            name={outcome === 'win' ? 'trophy' : outcome === 'draw' ? 'handshake' : 'dizzyFace'}
            className={compact ? 'size-10 shrink-0' : 'size-16'}
            float
          />
          <div className="flex min-w-0 flex-col">
            <h2 className={cn('arcade-title', compact ? 'text-xl' : 'text-2xl')}>{title}</h2>
            <span className="text-sm font-semibold text-muted-foreground">{reason}</span>
          </div>
        </div>
        {game.savedId ? (
          <div className="grid w-full grid-cols-2 gap-2">
            <Button asChild variant="accent" size="sm">
              <Link to="/games/$id/review" params={{ id: game.savedId }}>
                <Sparkles /> <Trans>Review</Trans>
              </Link>
            </Button>
            <Button variant="secondary" size="sm" asChild>
              <Link to="/games/$id" params={{ id: game.savedId }}>
                <PlayCircle /> <Trans>Replay</Trans>
              </Link>
            </Button>
          </div>
        ) : saving ? (
          <span className="text-sm text-muted-foreground">
            <Trans>Saving your game...</Trans>
          </span>
        ) : saveError ? (
          <div className="flex items-center gap-2 rounded-2xl bg-destructive/15 py-1 pr-1 pl-3 text-left">
            <span className="min-w-0 flex-1 text-sm">
              <Trans>Couldn't save: {saveError}</Trans>
            </span>
            <Button size="sm" variant="secondary" onClick={onRetrySave}>
              <RotateCcw /> <Trans>Try again</Trans>
            </Button>
          </div>
        ) : signedOut && game.moves.length > 0 && !isDiscord ? (
          <Button variant="discord" size="sm" onClick={onSignIn}>
            <LogIn /> <Trans>Sign in to save it</Trans>
          </Button>
        ) : null}
        <div className="grid w-full grid-cols-2 gap-2">
          <Button size="sm" onClick={onRematch}>
            <RotateCcw /> <Trans>Again</Trans>
          </Button>
          <Button variant="secondary" size="sm" onClick={onSetup}>
            <Settings2 /> <Trans>New bot</Trans>
          </Button>
          {onTakeback && (
            <Button variant="secondary" size="sm" className="col-span-2" onClick={onTakeback}>
              <Undo2 /> <Trans>Take back</Trans>
            </Button>
          )}
        </div>
        <FirstWinInvite occasion={game.id} first={firstWin} />
      </Panel>
    </motion.div>
  );
}
