import { Trans, useLingui } from '@lingui/react/macro';
import { type Eval, explainMove, isError, type MoveInput, moveToUci, otherSide, toWhiteEval, uciToMove, winPercentFor } from '@rok/rules';
import { Chess } from 'chess.js';
import { ArrowLeft, Check, Eye, Lightbulb, RotateCcw, SkipForward, X } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type Arrow, Board8 } from '@/boards/Board8';
import { GameFrame } from '@/boards/GameFrame';
import { isAbortError } from '@/lib/engine/engine';
import { useEngine } from '@/lib/engine/useEngine';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { EmptyState, InfoHint, Panel, Stars } from '@/ui/kit';
import { playedHere, retryPrompt, tryFeedback } from './explainText';
import { BEST_ARROW } from './labels';
import { gradeTry, moveNumber, outcomeText, type RetryOutcome, retryStars, retryTargets, sideOfMove, TRIES } from './model';
import { AnalysisMeter, WRAPPING } from './parts';
import { WIDE } from './StepView';
import type { ReviewSearch } from './search';
import { ANALYSIS_DEPTH } from './useGameAnalysis';
import type { ReviewModel } from './useReview';

/** Time cap for grading one try; the depth matches the review so verdicts agree with it. */
const CHECK_MS = 1500;

interface Props {
  model: ReviewModel;
  /** Retry only this move (from step through); otherwise the viewer's mistakes, misses and blunders. */
  only?: number;
  go: (search: ReviewSearch) => void;
}

/** Screens 23 and 24: replay each mistake position, find a better move, then see the results with stars. */
export function RetryView({ model, only, go }: Props) {
  const { t } = useLingui();
  const { analysis, reviews, mySide } = model;
  const targets = useMemo(() => {
    if (only === undefined) return retryTargets(reviews, mySide).map((r) => r.index);
    const r = reviews[only];
    return r && isError(r.classification) ? [only] : [];
  }, [only, reviews, mySide]);

  if (analysis.status !== 'done') {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 pt-10">
        <h1 className="arcade-title text-3xl">
          <Trans>Retry your mistakes</Trans>
        </h1>
        <p className="font-semibold text-muted-foreground">
          <Trans>The computer is checking your game first.</Trans>
        </p>
        <AnalysisMeter analysis={analysis} />
      </div>
    );
  }
  if (targets.length === 0) {
    return (
      <EmptyState
        illustration="sparkles"
        title={t`Nothing to retry`}
        description={t`No mistakes or blunders in this game. Nice!`}
        action={
          <Button onClick={() => go({ view: 'report' })}>
            <Trans>Back to the report</Trans>
          </Button>
        }
      />
    );
  }
  return <RetryRound key={targets.join(',')} model={model} targets={targets} go={go} />;
}

interface Try {
  uci: string;
  san: string;
  ok: boolean;
}

function RetryRound({ model, targets, go }: { model: ReviewModel; targets: number[]; go: (search: ReviewSearch) => void }) {
  const [queue, setQueue] = useState(targets);
  const [pos, setPos] = useState(0);
  const [outcomes, setOutcomes] = useState<RetryOutcome[]>([]);
  if (pos >= queue.length) {
    return (
      <Results
        model={model}
        outcomes={outcomes}
        onAgain={(missed) => {
          setQueue(missed);
          setPos(0);
          setOutcomes([]);
        }}
        go={go}
      />
    );
  }
  return (
    <Position
      key={`${pos}-${queue[pos]}`}
      model={model}
      index={queue[pos]!}
      pos={pos}
      queue={queue}
      outcomes={outcomes}
      onDone={(outcome, advance) => {
        setOutcomes((o) => [...o.filter((x) => x.index !== outcome.index), outcome]);
        if (advance) setPos((p) => p + 1);
      }}
      onNext={() => setPos((p) => p + 1)}
    />
  );
}

function Position({
  model,
  index,
  pos,
  queue,
  outcomes,
  onDone,
  onNext,
}: {
  model: ReviewModel;
  index: number;
  pos: number;
  queue: number[];
  outcomes: RetryOutcome[];
  onDone: (outcome: RetryOutcome, advance: boolean) => void;
  onNext: () => void;
}) {
  const { t, i18n } = useLingui();
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const { engine, status: engineStatus } = useEngine();
  const fen = model.fens[index]!;
  const before = model.analysis.evals[index]!;
  const played = model.game.moves[index]!;
  const mover = sideOfMove(index, model.firstMover);
  const playedSan = model.steps[index]!.san;
  const explained = model.explain(index);

  const [tries, setTries] = useState<Try[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [trial, setTrial] = useState<string | null>(null);
  const [state, setState] = useState<'playing' | 'checking' | 'solved' | 'shown'>('playing');
  const [hint, setHint] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const finished = state === 'solved' || state === 'shown';
  const reveal = (text: string) => {
    setState('shown');
    setNote(text);
    onDone({ index, kind: 'shown' }, false);
  };
  const bestSan = before.best ? model.sanAt(index, before.best) : null;

  function record(attempt: Try, text: string) {
    const next = [...tries, attempt];
    setTries(next);
    setTrial(null);
    if (attempt.ok) {
      setState('solved');
      setTrial(attempt.uci);
      setNote(text);
      onDone({ index, kind: 'fixed', tries: next.length, uci: attempt.uci }, false);
    } else if (next.length >= TRIES) {
      reveal(bestSan ? `${text} ${t`The move was ${bestSan}.`}` : text);
    } else {
      setState('playing');
      setNote(text);
    }
  }

  async function check(uci: string, san: string) {
    setState('checking');
    setTrial(uci);
    setNote(t`Checking your move...`);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const chess = new Chess(fen);
      chess.move(uciToMove(uci));
      let after: Eval;
      let reply: string | null = null;
      if (chess.isCheckmate()) after = { type: 'mate', moves: 0, winner: mover };
      else if (chess.isDraw()) after = { type: 'cp', value: 0 };
      else {
        const res = await engine.search({ fen, moves: [uci], depth: ANALYSIS_DEPTH, movetime: CHECK_MS, signal: ctrl.signal });
        const top = res.lines[0];
        after = top ? toWhiteEval(top.score, otherSide(mover)) : { type: 'cp', value: 0 };
        reply = res.bestmove;
      }
      const drop = Math.max(0, winPercentFor(before.eval, mover) - winPercentFor(after, mover));
      const ok = gradeTry(uci, { best: before.best, played }, drop) === 'pass';
      if (ok) {
        record({ uci, san, ok }, t`${san} works too. Nice find!`);
        return;
      }
      const why = explainMove({ fen, played: uci, best: before.best, reply, before: before.eval, after });
      record({ uci, san, ok }, tryFeedback(i18n, why, san));
    } catch (err) {
      if (isAbortError(err)) return;
      setTrial(null);
      setState('playing');
      setNote(t`The computer couldn't check that move. Try again.`);
    }
  }

  function onMove(move: MoveInput): boolean {
    if (state !== 'playing' || tries.length >= TRIES) return false;
    const uci = moveToUci(move);
    const san = new Chess(fen).move(move).san;
    const verdict = gradeTry(uci, { best: before.best, played });
    if (verdict === 'pass') record({ uci, san, ok: true }, t`${san} is the best move. Well done!`);
    else if (verdict === 'fail') record({ uci, san, ok: false }, t`${san} is what you played in the game. Look for something better.`);
    else if (engineStatus === 'ready') void check(uci, san);
    else return false;
    return true;
  }

  const shownFen = useMemo(() => {
    if (!trial) return fen;
    const chess = new Chess(fen);
    chess.move(uciToMove(trial));
    return chess.fen();
  }, [fen, trial]);
  const arrows: Arrow[] =
    state === 'shown' && before.best
      ? [{ startSquare: before.best.slice(0, 2), endSquare: before.best.slice(2, 4), color: BEST_ARROW }]
      : [];
  const board = (
    <Board8
      fen={shownFen}
      orientation={mover}
      movable={state === 'playing' ? mover : null}
      onMove={onMove}
      lastMove={trial ? { from: trial.slice(0, 2), to: trial.slice(2, 4) } : null}
      arrows={arrows}
      marks={hint && before.best && !finished ? { circles: [before.best.slice(0, 2)] } : undefined}
      reserve={0}
      className="w-full"
    />
  );

  const number = (i: number) => moveNumber(i, model.firstMover, model.firstMoveNumber);
  const at = pos + 1;
  const count = queue.length;
  const label = (
    <span className="arcade-label text-xs text-pink">
      <Trans>
        Retry your mistakes · {at} of {count}
      </Trans>
    </span>
  );
  const prompt = explained ? retryPrompt(i18n, explained.explanation, playedSan) : playedHere(i18n, playedSan);
  const strip = (
    <ol className="flex gap-1.5" aria-label={t`Positions in this round`}>
      {queue.map((i, k) => {
        const outcome = outcomes.find((o) => o.index === i);
        const move = number(i);
        const color = outcome ? (outcome.kind === 'fixed' ? 'bg-primary' : 'bg-warning') : k === pos ? 'bg-pink' : 'bg-ink';
        return (
          <li key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className={cn('h-3 w-full rounded-full border-2 border-ink', color)} />
            <span className="text-[11px] font-bold text-muted-foreground">{t`Move ${move}`}</span>
          </li>
        );
      })}
    </ol>
  );
  const slots = (
    <div className="flex items-center gap-2">
      {Array.from({ length: TRIES }, (_, k) => {
        const tried = tries[k];
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed number of try slots
            key={k}
            className={cn(
              'grid size-11 place-items-center rounded-[12px] border-[3px] border-ink text-ink',
              tried ? (tried.ok ? 'bg-primary' : 'bg-destructive') : 'bg-muted',
            )}
            role="img"
            aria-label={tried ? (tried.ok ? t`${tried.san}: fixed` : t`${tried.san}: not it`) : t`Try left`}
          >
            {tried && (tried.ok ? <Check className="size-5" strokeWidth={3} /> : <X className="size-5" strokeWidth={3} />)}
          </span>
        );
      })}
    </div>
  );
  const last = pos === queue.length - 1;
  const buttons = finished ? (
    <Button onClick={onNext}>{last ? <Trans>See results</Trans> : <Trans>Next position</Trans>}</Button>
  ) : (
    <>
      <Button variant="accent" disabled={hint || !before.best} onClick={() => setHint(true)}>
        <Lightbulb /> <Trans>Hint: which piece?</Trans>
      </Button>
      <Button
        variant="secondary"
        disabled={state === 'checking'}
        onClick={() => reveal(bestSan ? t`The move was ${bestSan}.` : t`Here is the move.`)}
      >
        <Eye /> <Trans>Show me</Trans>
      </Button>
      <Button variant="quiet" size="sm" disabled={state === 'checking'} onClick={() => onDone({ index, kind: 'skipped' }, true)}>
        <SkipForward /> <Trans>Skip this one</Trans>
      </Button>
    </>
  );
  const triesPanel = (
    <Panel className="flex flex-col gap-2 p-3">
      <span className="arcade-label flex items-center gap-1.5 text-xs text-accent">
        <Trans>Tries</Trans>
        <InfoHint title={t`How a try is checked`}>
          <Trans>
            The computer's best move passes at once. Any other move passes when the computer finds it about as good. You get three tries.
          </Trans>
        </InfoHint>
      </span>
      {slots}
      {note && (
        <p aria-live="polite" className={cn('text-sm font-bold', state === 'solved' ? 'text-primary' : 'text-muted-foreground')}>
          {note}
        </p>
      )}
    </Panel>
  );
  const toMove = mover === 'white' ? t`White to move.` : t`Black to move.`;

  if (compact) {
    return (
      <GameFrame
        board={board}
        top={
          <span className="arcade-label text-xs">
            <Trans>Find a better move</Trans>
          </span>
        }
        bottom={slots}
        controls={
          finished ? (
            <Button size="sm" onClick={onNext}>
              <Trans>Next</Trans>
            </Button>
          ) : null
        }
      />
    );
  }

  if (wide) {
    return (
      <GameFrame
        board={board}
        left={
          <div className="flex flex-col gap-3">
            {label}
            <h1 className="arcade-title text-4xl leading-none">
              <Trans>Find a better move</Trans>
            </h1>
            <p className="font-semibold text-muted-foreground">
              {prompt} {toMove}
            </p>
            {strip}
          </div>
        }
        side={
          <div className="my-auto flex flex-col gap-3">
            {triesPanel}
            <div className="flex flex-col gap-3">{buttons}</div>
          </div>
        }
      />
    );
  }

  return (
    <GameFrame
      board={board}
      top={
        <div className="flex flex-col gap-1.5">
          {label}
          <p className="text-sm font-semibold text-muted-foreground">
            {prompt} {toMove}
          </p>
          {strip}
        </div>
      }
      bottom={
        <div className="flex items-center gap-3">
          {slots}
          {note && <p className="line-clamp-2 min-w-0 flex-1 text-xs font-bold text-muted-foreground">{note}</p>}
        </div>
      }
      controls={buttons}
    />
  );
}

function Results({
  model,
  outcomes,
  onAgain,
  go,
}: {
  model: ReviewModel;
  outcomes: RetryOutcome[];
  onAgain: (missed: number[]) => void;
  go: (search: ReviewSearch) => void;
}) {
  const { t } = useLingui();
  const fixed = outcomes.filter((o) => o.kind === 'fixed').length;
  const total = outcomes.length;
  const missed = outcomes.filter((o) => o.kind !== 'fixed').map((o) => o.index);
  const missedMove = missed[0] === undefined ? 0 : moveNumber(missed[0], model.firstMover, model.firstMoveNumber);
  const stars = retryStars(outcomes);
  const sorted = [...outcomes].sort((a, b) => a.index - b.index);
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-5 pt-4 pb-8 text-center sm:pt-10">
      <span className="arcade-label text-sm text-pink">
        <Trans>Retry your mistakes</Trans>
      </span>
      <h1 className="arcade-title text-5xl text-primary [text-shadow:4px_4px_0_var(--pink)] sm:text-7xl">
        <Trans>
          {fixed} of {total} fixed
        </Trans>
      </h1>
      <Stars value={stars} size="lg" animate />
      <ul className="grid w-full justify-center gap-3 sm:grid-cols-[repeat(auto-fit,minmax(14rem,17rem))]">
        {sorted.map((o) => (
          <ResultCard key={o.index} model={model} outcome={o} />
        ))}
      </ul>
      <div className="flex flex-wrap justify-center gap-x-3 gap-y-4">
        {missed.length > 0 && (
          <Button size="lg" className={cn(WRAPPING, 'min-h-14 max-w-full')} onClick={() => onAgain(missed)}>
            <RotateCcw /> {missed.length === 1 ? t`Try move ${missedMove} again` : t`Try the missed ones again`}
          </Button>
        )}
        <Button size="lg" variant="secondary" className={cn(WRAPPING, 'min-h-14 max-w-full')} onClick={() => go({ view: 'report' })}>
          <ArrowLeft /> <Trans>Back to the report</Trans>
        </Button>
      </div>
    </div>
  );
}

function ResultCard({ model, outcome }: { model: ReviewModel; outcome: RetryOutcome }) {
  const { t } = useLingui();
  const move = moveNumber(outcome.index, model.firstMover, model.firstMoveNumber);
  const best = model.analysis.evals[outcome.index]?.best ?? null;
  const found = outcome.kind === 'fixed' ? outcome.uci : best;
  const icon: Record<RetryOutcome['kind'], ReactNode> = {
    fixed: <Check className="size-4" strokeWidth={3} />,
    shown: <Eye className="size-4" strokeWidth={3} />,
    skipped: <SkipForward className="size-4" strokeWidth={3} />,
  };
  const iconBg = { fixed: 'bg-primary', shown: 'bg-warning', skipped: 'bg-surface-2 text-foreground' }[outcome.kind];
  return (
    <li>
      <Panel className="flex flex-col gap-2 p-4 text-left">
        <div className="flex items-center justify-between">
          <span className="arcade-label text-sm">
            <Trans>Move {move}</Trans>
          </span>
          <span className={cn('grid size-8 place-items-center rounded-[10px] border-[3px] border-ink text-ink', iconBg)}>
            {icon[outcome.kind]}
          </span>
        </div>
        <span className="flex items-center gap-2 text-sm font-black">
          <s className="text-muted-foreground">{model.steps[outcome.index]?.san}</s>
          <span className="text-muted-foreground" aria-hidden>
            ›
          </span>
          <span className="text-primary">{found ? model.sanAt(outcome.index, found) : '?'}</span>
        </span>
        <span className="text-xs font-bold text-muted-foreground">{t(outcomeText(outcome))}</span>
      </Panel>
    </li>
  );
}
