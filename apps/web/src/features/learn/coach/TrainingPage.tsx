import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { aiLevel, type DangerItem, levelSearch, type MoveInput, moveToUci, pickMove, replayMoves, START_FEN, sideOf } from '@rok/rules';
import { useMutation } from '@tanstack/react-query';
import { Check, Eye, EyeOff, Flag, Lightbulb, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { type ComputerGame, gamePgn, newGame, outcomeOf, resigned, withMove } from '@/features/computer/game';
import { isAbortError } from '@/lib/engine/engine';
import { levelName } from '@/lib/engine/levels';
import { useEngine } from '@/lib/engine/useEngine';
import { localStore } from '@/lib/storage';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import { dangerText } from './dangerText';
import { dangerMarks, useDangerCheck, useIdea } from './useDangerCheck';

const GAME_KEY = 'chessdc.learn.training';
const COACH_KEY = 'chessdc.learn.coachHidden';
const RESERVE = 150;

function loadTraining(): ComputerGame | null {
  try {
    const g = JSON.parse(localStore.get(GAME_KEY) ?? 'null') as ComputerGame | null;
    if (g?.v !== 2 || !Array.isArray(g.moves)) return null;
    replayMoves(START_FEN, g.moves);
    return g;
  } catch {
    return null;
  }
}

const startGame = (level: number) => newGame({ level, color: 'white', hints: true, takebacks: false, clock: 'none' }, Date.now());

/**
 * Training mode (canvas 04): a game against the in-browser bot with the coach's danger check before every
 * move. Saved like a computer game; a game started from the weekly plan ticks the plan's training step.
 */
export function TrainingPage({ level: wanted, fromPlan }: { level?: number; fromPlan: boolean }) {
  const { t, i18n } = useLingui();
  const { engine, status } = useEngine();
  const [game, setGame] = useState<ComputerGame>(() => {
    const saved = loadTraining();
    return saved && !saved.end && (wanted === undefined || saved.level === wanted) ? saved : startGame(wanted ?? saved?.level ?? 2);
  });
  const [coachHidden, setCoachHidden] = useState(() => localStore.get(COACH_KEY) === '1');
  const [searchError, setSearchError] = useState<string | null>(null);
  const turnStarted = useRef(performance.now());

  useEffect(() => {
    localStore.set(GAME_KEY, JSON.stringify(game));
  }, [game]);

  const { chess, fen } = useMemo(() => {
    const { chess } = replayMoves(START_FEN, game.moves);
    return { chess, fen: chess.fen() };
  }, [game.moves]);
  const myTurn = !game.end && sideOf(chess.turn()) === game.color;
  const bot = aiLevel(game.level);
  const botName = i18n._(levelName(game.level));

  // biome-ignore lint/correctness/useExhaustiveDependencies: the move timer restarts with every new position
  useEffect(() => {
    turnStarted.current = performance.now();
  }, [game.moves]);

  // The bot's reply, as on /computer: search at its level, pick, then a short human-ish pause.
  useEffect(() => {
    if (game.end || myTurn || status !== 'ready') return;
    const searched = game.moves;
    const ctrl = new AbortController();
    let timer: number | undefined;
    const started = performance.now();
    engine
      .search({ ...levelSearch(bot, START_FEN, searched), signal: ctrl.signal })
      .then((res) => {
        const uci = pickMove(res, bot);
        if (!uci) return;
        const pause = Math.max(0, 400 + Math.random() * 500 - (performance.now() - started));
        timer = window.setTimeout(
          () => setGame((g) => (g.moves === searched && !g.end ? withMove(g, uci, Math.round(performance.now() - started)) : g)),
          pause,
        );
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) setSearchError(errorMessage(err));
      });
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [game.end, game.moves, myTurn, status, engine, bot]);

  const coachOn = !coachHidden && myTurn && status === 'ready';
  const danger = useDangerCheck(engine, fen, coachOn);
  const { idea, busy: ideaBusy, ask } = useIdea(engine, fen);
  const marks = coachOn ? dangerMarks(danger.report, idea) : { arrows: [], circles: [] };

  const save = useSaveTraining(game, setGame);
  usePlanStep(fromPlan && save.saved);

  function onMove(move: MoveInput): boolean {
    if (!myTurn) return false;
    const ms = Math.round(performance.now() - turnStarted.current);
    setGame((g) => (g.end ? g : withMove(g, moveToUci(move), ms)));
    return true;
  }

  function toggleCoach() {
    setCoachHidden((h) => {
      localStore.set(COACH_KEY, h ? '0' : '1');
      return !h;
    });
  }

  const last = game.moves[game.moves.length - 1];
  const outcome = outcomeOf(game);
  const saveError = save.error ?? '';

  const intro = (
    <div className="flex flex-col gap-3">
      <p className="hidden text-[15px] font-bold leading-snug text-muted-foreground lg:block">
        <Trans>The coach runs the same three checks strong players do, until it becomes a habit. Turn it off any time.</Trans>
      </p>
      <div className="flex flex-wrap gap-x-2 gap-y-3">
        <Button variant="secondary" size="sm" onClick={toggleCoach}>
          {coachHidden ? <Eye /> : <EyeOff />} {coachHidden ? <Trans>Show the coach</Trans> : <Trans>Hide the coach</Trans>}
        </Button>
        {!game.end && game.moves.length > 0 && (
          <Button variant="quiet" size="sm" onClick={() => setGame((g) => resigned(g))}>
            <Flag /> <Trans>Resign</Trans>
          </Button>
        )}
      </div>
      {game.end && (
        <div className="arcade-panel flex flex-col gap-2 p-3">
          <span className="arcade-label text-base">
            {outcome === 'win' ? <Trans>You won!</Trans> : outcome === 'loss' ? <Trans>The bot won</Trans> : <Trans>A draw</Trans>}
          </span>
          {save.error ? (
            <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-pink">
              <Trans>Couldn't save the game. {saveError}</Trans>
              <Button variant="secondary" size="sm" onClick={save.retry}>
                <Trans>Try again</Trans>
              </Button>
            </span>
          ) : (
            <span className="text-xs font-bold text-muted-foreground">
              {save.saved ? <Trans>Saved to your games. The coach will look at it for your weak spots.</Trans> : <Trans>Saving…</Trans>}
            </span>
          )}
          <Button variant="accent" onClick={() => setGame(startGame(game.level))}>
            <RotateCcw /> <Trans>New game</Trans>
          </Button>
        </div>
      )}
      {(searchError || danger.error) && <p className="text-sm font-bold text-pink">{searchError ?? danger.error}</p>}
    </div>
  );

  return (
    <LearnBoardLayout
      eyebrow={t`Training mode`}
      title={t`Before you move, look for danger`}
      summary={t`Training game vs ${botName} bot`}
      prompt={
        <div className="flex flex-col gap-3">
          <span className="text-sm font-bold text-muted-foreground">
            <Trans>vs {botName} bot</Trans>
          </span>
          {coachOn && danger.report && <DangerStrip report={danger.report} />}
          {intro}
        </div>
      }
      board={
        <Board8
          fen={fen}
          orientation={game.color}
          movable={myTurn ? game.color : null}
          onMove={onMove}
          lastMove={last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null}
          arrows={marks.arrows}
          marks={{ circles: marks.circles }}
          reserve={RESERVE}
        />
      }
      panel={
        coachHidden ? (
          <div className="arcade-panel p-4 text-sm font-bold text-muted-foreground">
            <Trans>The coach is resting. Show it again any time.</Trans>
          </div>
        ) : (
          <div className="arcade-panel flex flex-col gap-3 p-4">
            <span className="flex items-center gap-1">
              <span className="arcade-label text-sm text-accent">
                <Trans>Danger check</Trans>
              </span>
              <InfoHint title={msg`Danger check`}>
                <Trans>
                  Before every move, ask three questions: can anyone give check, can anything be taken, and what does the other side want to
                  do next? Strong players do this every move.
                </Trans>
              </InfoHint>
            </span>
            {!myTurn && !game.end ? (
              <p className="text-sm font-bold text-muted-foreground">
                <Trans>The bot is thinking. The check runs on your turn.</Trans>
              </p>
            ) : game.end ? (
              <p className="text-sm font-bold text-muted-foreground">
                <Trans>Game over. Start a new one to keep practicing.</Trans>
              </p>
            ) : (
              <>
                <DangerRow title={t`Checks`} item={danger.report?.checks ?? null} />
                <DangerRow title={t`Captures`} item={danger.report?.captures ?? null} />
                <DangerRow title={t`Threats`} item={danger.report?.threats ?? null} />
                <div className="rounded-[14px] border-3 border-ink bg-background/40 p-3 text-sm font-bold">
                  {idea ? (
                    <RichText text={ideaText(i18n, idea.san, idea.reason)} />
                  ) : (
                    <div className="flex flex-col gap-2">
                      <span>
                        <Trans>Stuck? The coach has an idea for your move.</Trans>
                      </span>
                      <Button variant="secondary" size="sm" onClick={() => void ask()} disabled={ideaBusy || status !== 'ready'}>
                        <Lightbulb /> {ideaBusy ? <Trans>Thinking…</Trans> : <Trans>Show the idea</Trans>}
                      </Button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )
      }
    />
  );
}

/** "Idea: [[Nf3]]. It forks…" with the pattern that explains it, or a plain "is a good move here". */
function ideaText(i18n: I18n, san: string, reason: string | null): string {
  return reason ? i18n._(msg`Idea: [[${san}]]. ${reason}`) : i18n._(msg`Idea: [[${san}]] is a good move here.`);
}

function StatusIcon({ ok }: { ok: boolean | null }) {
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-[10px] border-3 border-ink text-ink [&_svg]:size-4',
        ok === null ? 'bg-surface-3' : ok ? 'bg-primary' : 'bg-pink',
      )}
    >
      {ok === null ? <span className="size-2 animate-pulse rounded-full bg-muted-foreground" /> : ok ? <Check /> : <X />}
    </span>
  );
}

function DangerRow({ title, item }: { title: string; item: DangerItem | null }) {
  const { i18n } = useLingui();
  return (
    <div className="flex items-start gap-3 border-t-2 border-ink/60 pt-3 first-of-type:border-t-0 first-of-type:pt-0">
      <StatusIcon ok={item?.ok ?? null} />
      <span className="flex flex-col">
        <span className="arcade-label text-sm">{title}</span>
        <span className="text-[13px] font-bold leading-snug text-muted-foreground">
          {item ? dangerText(i18n, item.say) : <Trans>Looking for threats…</Trans>}
        </span>
      </span>
    </div>
  );
}

/** Phones: the three verdicts in one line above the board; the sentences are in the panel below. */
function DangerStrip({ report }: { report: { checks: DangerItem; captures: DangerItem; threats: DangerItem | null } }) {
  const { t } = useLingui();
  const rows: [string, DangerItem | null][] = [
    [t`Checks`, report.checks],
    [t`Captures`, report.captures],
    [t`Threats`, report.threats],
  ];
  return (
    <div className="flex flex-wrap gap-2 lg:hidden">
      {rows.map(([title, item]) => (
        <span key={title} className="flex items-center gap-1.5 text-xs font-bold">
          <StatusIcon ok={item?.ok ?? null} /> {title}
        </span>
      ))}
    </div>
  );
}

/** Saves the finished training game like a computer game, once. */
function useSaveTraining(game: ComputerGame, setGame: (f: (g: ComputerGame) => ComputerGame) => void) {
  const trpc = useTRPC();
  const user = useSession((s) => s.user);
  const save = useMutation({
    ...trpc.games.save.mutationOptions(),
    retry: 2,
    onSuccess: ({ id }, input) => setGame((g) => (g.id === input.clientId ? { ...g, savedId: id } : g)),
  });
  const { mutate, reset } = save;
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (!game.end || game.savedId || !user || game.moves.length === 0 || started.current === game.id) return;
    started.current = game.id;
    const side = (c: ComputerGame['color']) =>
      c === game.color ? ({ kind: 'me' } as const) : ({ kind: 'ai', level: game.level } as const);
    mutate({
      origin: 'computer',
      pgn: gamePgn(game, user.name, `Computer (level ${game.level})`),
      white: side('white'),
      black: side('black'),
      termination: game.end.termination,
      moveTimes: game.moveTimes,
      clientId: game.id,
    });
  }, [game, user, mutate]);
  return {
    saved: game.savedId !== null,
    error: save.isError ? errorMessage(save.error) : null,
    retry: () => {
      started.current = null;
      reset();
      setGame((g) => ({ ...g }));
    },
  };
}

/** A finished game started from the plan ticks its training step (step 3, index 2). */
function usePlanStep(finished: boolean) {
  const trpc = useTRPC();
  const { mutate } = useMutation({ ...trpc.learn.coach.planStep.mutationOptions(), retry: 2 });
  const sent = useRef(false);
  useEffect(() => {
    if (!finished || sent.current) return;
    sent.current = true;
    mutate({ step: 2 });
  }, [finished, mutate]);
}
