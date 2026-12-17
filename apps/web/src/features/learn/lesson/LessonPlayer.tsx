import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { collectMistakes, type LonePiece, pieceMoves } from '@rok/rules';
import type { Lesson, LessonStep, Marks } from '@rok/shared';
import { Chess } from 'chess.js';
import { ArrowRight, Lightbulb, RotateCcw } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type Arrow, Board8 } from '@/boards/Board8';
import { useBoardFlipped } from '@/boards/BoardFlip';
import type { BoardMarks } from '@/boards/boardMarks';
import { squareXY } from '@/boards/boardMarks';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { GLOSSARY, type TermId } from '@/ui/kit/glossary';
import { Term } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import { StepBar } from '../layout/StepBar';
import {
  collectFen,
  type Grading,
  isGraded,
  judgeMove,
  type LessonResult,
  playerStart,
  playUci,
  resultStars,
  sideToMove,
  termIn,
  uciToMove,
} from './lessonLogic';

export type { LessonResult } from './lessonLogic';

export interface LessonPlayerProps {
  /** The lesson to play (shared `Lesson` format). Remount with a new `key` to play another one. */
  lesson: Pick<Lesson, 'title' | 'steps'>;
  /** Small line above the title, e.g. "How pieces move · lesson 3". */
  eyebrow?: string;
  /** Picture-in-picture line ("Learning: …"); defaults to the title. */
  summary?: string;
  /**
   * 'lesson' (default): wrong tries and hints cost a star each (3 to 1).
   * 'checkpoint': every step is a puzzle; one wrong move fails it and shows the answer, stars from clean puzzles (6/5/4).
   */
  grading?: Grading;
  /** Called once when the last step is finished. The player never talks to the server; record the result here. */
  onFinish?: (result: LessonResult) => void;
  /** The panel shown after finishing (default: the stars and Play again). `restart` replays the lesson from step 1. */
  finish?: (result: LessonResult, restart: () => void) => ReactNode;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** Phone heights (px) of what sits below the board, per step kind, so the board leaves room for it. */
const PHONE_PANEL = { explain: 60, move: 60, collect: 110, finish: 178 } as const;

/**
 * Height the rest of the screen takes, so the board fills what is left and nothing scrolls:
 * wide screens keep text and panel beside the board; phones stack title, prompt and panel around it,
 * so the reserve there depends on the step's panel (answers take a row each).
 */
function useBoardReserve(step: LessonStep | undefined, finished: boolean): { reserve: number; phone: boolean } {
  const compact = useIsCompact();
  const phone = useMediaQuery('(max-width: 1023px)');
  if (compact) return { reserve: 16, phone };
  if (!phone) return { reserve: 150, phone };
  const panel = finished
    ? PHONE_PANEL.finish
    : step?.kind === 'choose'
      ? 60 + 50 * step.options.length
      : PHONE_PANEL[step?.kind ?? 'explain'];
  // The coach bubble grows with the text: about 0.8px of height per character past two short lines.
  const text = !finished && step && 'text' in step ? step.text.length : 0;
  return { reserve: 282 + panel + Math.max(0, text - 100) * 0.8, phone };
}
const REPLY_MS = 500;
const TINT: Record<string, string> = {
  lime: 'rgb(184 255 60 / 0.85)',
  cyan: 'rgb(60 224 255 / 0.85)',
  pink: 'rgb(255 95 150 / 0.85)',
  orange: 'rgb(255 150 60 / 0.85)',
};
/** Chess words the lesson text may use, shown as tappable definitions under the coach bubble. */
const LESSON_TERMS: readonly TermId[] = [
  'check',
  'checkmate',
  'stalemate',
  'castling',
  'en-passant',
  'promotion',
  'material',
  'fork',
  'pin',
  'skewer',
  'back-rank',
  'hanging-piece',
];

type Feedback = { tone: 'good' | 'bad' | 'info'; text: string } | null;

interface Slots {
  text: string;
  feedback?: Feedback;
  board: ReactNode;
  panel?: ReactNode;
}

interface StepProps<K extends LessonStep['kind']> {
  step: Extract<LessonStep, { kind: K }>;
  grading: Grading;
  frame: (slots: Slots) => ReactNode;
  onMistake: (count?: number) => void;
  /** The step is finished; `clean` = no mistake or hint. */
  onDone: (clean: boolean) => void;
  /** Board8 `reserve` for the current screen. */
  reserve: number;
}

/**
 * Plays one lesson: explain, move, choose and collect steps with the coach bubble, the step bar and a
 * step panel, then the stars. Used by the Chess School and by the openings, endgames and exercises areas
 * (traps, structures, good and bad pieces). Grading happens here; recording is the caller's job (`onFinish`).
 */
export function LessonPlayer({ lesson, eyebrow, summary, grading = 'lesson', onFinish, finish }: LessonPlayerProps) {
  const { t } = useLingui();
  const [run, setRun] = useState(0);
  const [index, setIndex] = useState(0);
  const [stepDone, setStepDone] = useState(false);
  const [result, setResult] = useState<LessonResult | null>(null);
  const totals = useRef({ mistakes: 0, solved: 0, started: Date.now() });

  const steps = lesson.steps;
  const step = steps[index];
  const { reserve, phone } = useBoardReserve(step, !!result);
  // The latest position shown: a finished move step's position after its line, else the nearest step's FEN.
  const lastFen = useMemo(() => {
    for (let i = Math.min(index, steps.length - 1); i >= 0; i--) {
      const s = steps[i];
      if (!s || !('fen' in s) || !s.fen) continue;
      if (s.kind !== 'move' || (i === index && !result)) return s.fen;
      return s.line.reduce<string>((fen, uci) => playUci(fen, uci) ?? fen, playerStart(s).fen);
    }
    return START_FEN;
  }, [steps, index, result]);

  function restart() {
    totals.current = { mistakes: 0, solved: 0, started: Date.now() };
    setIndex(0);
    setStepDone(false);
    setResult(null);
    setRun((r) => r + 1);
  }

  function next() {
    if (index + 1 < steps.length) {
      setIndex(index + 1);
      setStepDone(false);
      return;
    }
    const { mistakes, solved, started } = totals.current;
    const done: LessonResult = {
      stars: resultStars(grading, mistakes, solved),
      mistakes,
      solved,
      graded: steps.filter(isGraded).length,
      ms: Date.now() - started,
    };
    setResult(done);
    onFinish?.(done);
  }

  const frame = ({ text, feedback, board, panel }: Slots) => (
    <LearnBoardLayout
      eyebrow={eyebrow}
      title={lesson.title}
      summary={summary ?? lesson.title}
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <StepBar steps={steps.length} current={result ? steps.length : index} />
          <CoachBubble text={phone && feedback ? undefined : text}>
            {feedback && (
              <p
                className={cn(
                  !phone && 'mt-2 border-t-2 border-ink/40 pt-2',
                  feedback.tone === 'good' && 'text-primary',
                  feedback.tone === 'bad' && 'text-pink',
                )}
              >
                <RichText text={feedback.text} />
              </p>
            )}
          </CoachBubble>
          <StepTerms text={text} />
        </div>
      }
      board={board}
      panel={
        <>
          {panel}
          {(stepDone || step?.kind === 'explain') && !result && (
            <Button size="lg" onClick={next} className="w-full">
              {index + 1 < steps.length ? <Trans>Next</Trans> : <Trans>Finish</Trans>} <ArrowRight />
            </Button>
          )}
        </>
      }
    />
  );

  if (result)
    return frame({
      text: result.stars > 0 ? t`Lesson complete. Well played!` : t`Not this time. Try the puzzles again.`,
      board: <Board8 fen={lastFen} reserve={reserve} sounds={false} />,
      panel: finish ? finish(result, restart) : <DefaultFinish result={result} grading={grading} onRestart={restart} />,
    });
  if (!step) return null;

  const key = `${run}-${index}`;
  const props = {
    grading,
    reserve,
    frame,
    onMistake: (count = 1) => {
      totals.current.mistakes += count;
    },
    onDone: (clean: boolean) => {
      if (clean && isGraded(step)) totals.current.solved += 1;
      setStepDone(true);
    },
  };
  switch (step.kind) {
    case 'explain':
      return <ExplainStep key={key} {...props} step={step} />;
    case 'move':
      return <MoveStep key={key} {...props} step={step} />;
    case 'choose':
      return <ChooseStep key={key} {...props} step={step} fallbackFen={lastFen} />;
    case 'collect':
      return <CollectStep key={key} {...props} step={step} />;
  }
}

function DefaultFinish({ result, grading, onRestart }: { result: LessonResult; grading: Grading; onRestart: () => void }) {
  const { solved, graded } = result;
  return (
    <Panel className="flex flex-col items-center gap-2 p-4 text-center">
      <span className="arcade-label text-xs text-muted-foreground">
        {grading === 'checkpoint' ? <Trans>Puzzles solved</Trans> : <Trans>Stars</Trans>}
      </span>
      <Stars value={result.stars} size="lg" animate />
      {grading === 'checkpoint' && (
        <span className="text-sm font-bold">
          <Trans>
            {solved} of {graded}
          </Trans>
        </span>
      )}
      <Button variant="secondary" size="sm" onClick={onRestart}>
        <RotateCcw /> <Trans>Play again</Trans>
      </Button>
    </Panel>
  );
}

/** Definitions for the chess words in the current text. Phones and PiP show the words without popovers. */
function StepTerms({ text }: { text: string }) {
  const { i18n } = useLingui();
  const lower = text.toLocaleLowerCase(i18n.locale);
  // \b only knows ASCII letters, so a Turkish word starting with ş or ç never matched: look for a non-letter instead.
  const found = LESSON_TERMS.filter((id) => termIn(lower, i18n._(GLOSSARY[id].title).toLocaleLowerCase(i18n.locale)));
  if (found.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground max-lg:hidden">
      <span className="arcade-label">
        <Trans>Words:</Trans>
      </span>
      {found.map((id) => (
        <Term key={id} id={id} />
      ))}
    </p>
  );
}

function boardMarks(marks: Marks | undefined, extra?: BoardMarks): BoardMarks | undefined {
  if (!marks && !extra) return undefined;
  return {
    circles: [...(marks?.circles ?? []), ...(extra?.circles ?? [])],
    good: [...(marks?.good ?? []), ...(extra?.good ?? [])],
    bad: [...(marks?.bad ?? []), ...(extra?.bad ?? [])],
  };
}

function boardArrows(marks: Marks | undefined): Arrow[] {
  return (marks?.arrows ?? []).map((a) => ({ startSquare: a.from, endSquare: a.to, color: TINT[a.tint ?? 'lime'] ?? TINT.lime! }));
}

/** An explanation needs no answer: the player shows Next right away. */
function ExplainStep({ step, frame, reserve }: StepProps<'explain'>) {
  return frame({
    text: step.text,
    board: (
      <Board8
        fen={step.fen}
        orientation={sideToMove(step.fen)}
        arrows={boardArrows(step.marks)}
        marks={boardMarks(step.marks)}
        reserve={reserve}
        sounds={false}
      />
    ),
  });
}

function MoveStep({ step, grading, frame, onMistake, onDone, reserve }: StepProps<'move'>) {
  const { t } = useLingui();
  const start = useMemo(() => playerStart(step), [step]);
  const side = sideToMove(start.fen);
  // With a setup move the board first shows the position before it, then plays it (animated) as the last move.
  const [fen, setFen] = useState(step.setup ? step.fen : start.fen);
  const [ply, setPly] = useState(0);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(step.setup ? null : start.lastMove);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [hinted, setHinted] = useState(false);
  const [state, setState] = useState<'play' | 'reply' | 'done'>(step.setup ? 'reply' : 'play');
  const clean = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (step.setup)
      timer.current = setTimeout(() => {
        setFen(start.fen);
        setLastMove(start.lastMove);
        setState('play');
      }, REPLY_MS);
    return () => clearTimeout(timer.current);
  }, [step.setup, start]);

  function finish(ok: boolean, text: Feedback) {
    setState('done');
    setFeedback(text);
    onDone(ok && clean.current);
  }

  function onMove(move: { from: string; to: string; promotion?: string }): boolean {
    if (state !== 'play') return false;
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const verdict = judgeMove(step, ply, fen, uci);
    if (!verdict.ok) {
      clean.current = false;
      onMistake();
      if (grading === 'checkpoint') {
        const answer = step.line[ply];
        const san = answer ? new Chess(fen).move(uciToMove(answer)).san : '';
        finish(false, { tone: 'bad', text: t`Not this one. The answer was [[${san}]].` });
        return false;
      }
      setFeedback({ tone: 'bad', text: verdict.why ?? t`Not quite. Try again.` });
      return false;
    }
    setFen(verdict.fen);
    setLastMove({ from: move.from, to: move.to });
    const after = ply + 1;
    const reply = step.line[after];
    if (step.accept === 'any-mate' || !reply) {
      finish(true, { tone: 'good', text: step.done });
      return true;
    }
    setState('reply');
    setFeedback({ tone: 'good', text: t`Good move!` });
    timer.current = setTimeout(() => {
      const next = playUci(verdict.fen, reply);
      if (!next) return finish(true, { tone: 'good', text: step.done });
      setFen(next);
      setLastMove({ from: reply.slice(0, 2), to: reply.slice(2, 4) });
      if (after + 1 >= step.line.length) return finish(true, { tone: 'good', text: step.done });
      setPly(after + 1);
      setState('play');
    }, REPLY_MS);
    return true;
  }

  function hint() {
    if (hinted) return;
    clean.current = false;
    onMistake();
    setHinted(true);
    setFeedback({ tone: 'info', text: step.hint });
  }

  const expected = step.line[ply];
  return frame({
    text: step.text,
    feedback,
    board: (
      <Board8
        fen={fen}
        orientation={side}
        movable={state === 'play' ? side : null}
        onMove={onMove}
        lastMove={lastMove}
        arrows={ply === 0 && state === 'play' ? boardArrows(step.marks) : []}
        marks={boardMarks(step.marks, hinted && expected && state === 'play' ? { circles: [expected.slice(0, 2)] } : undefined)}
        reserve={reserve}
      />
    ),
    panel:
      state === 'done' ? null : (
        <Button variant="secondary" onClick={hint} disabled={hinted} className="w-full">
          <Lightbulb /> {hinted ? <Trans>Hint shown</Trans> : <Trans>Hint</Trans>}
        </Button>
      ),
  });
}

function ChooseStep({ step, frame, onMistake, onDone, fallbackFen, reserve }: StepProps<'choose'> & { fallbackFen: string }) {
  const { t } = useLingui();
  const [wrong, setWrong] = useState<number[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const solved = picked !== null && !!step.options[picked]?.correct;

  function pick(i: number) {
    if (solved || wrong.includes(i)) return;
    setPicked(i);
    if (step.options[i]?.correct) onDone(wrong.length === 0);
    else {
      onMistake();
      setWrong([...wrong, i]);
    }
  }

  const answer = picked === null ? null : step.options[picked];
  const fen = step.fen ?? fallbackFen;
  return frame({
    text: step.text,
    feedback: answer ? { tone: answer.correct ? 'good' : 'bad', text: answer.why } : null,
    board: (
      <Board8
        fen={fen}
        orientation={sideToMove(fen)}
        arrows={boardArrows(step.marks)}
        marks={boardMarks(step.marks)}
        reserve={reserve}
        sounds={false}
      />
    ),
    panel: (
      <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0 lg:gap-3" aria-label={t`Answers`}>
        {step.options.map((o, i) => {
          const isWrong = wrong.includes(i);
          const isRight = solved && picked === i;
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed options of one step
              key={i}
              type="button"
              onClick={() => pick(i)}
              disabled={solved || isWrong}
              className={cn(
                'press-3d rounded-[14px] border-3 border-ink bg-card px-3 py-2 text-left text-sm font-extrabold lg:py-2.5',
                isRight && 'bg-primary text-ink',
                isWrong && 'bg-surface-2 text-muted-foreground line-through',
                !solved && !isWrong && 'hover:bg-surface-2',
              )}
            >
              {/* Marks take the button's color once filled or struck: lime notation would vanish on the lime pick. */}
              <RichText text={o.text} tinted={!isRight && !isWrong} />
            </button>
          );
        })}
      </fieldset>
    ),
  });
}

function CollectStep({ step, frame, onMistake, onDone, reserve }: StepProps<'collect'>) {
  const { t } = useLingui();
  const [at, setAt] = useState(step.from);
  const [got, setGot] = useState<string[]>([]);
  const [jumps, setJumps] = useState(0);
  const [last, setLast] = useState<{ from: string; to: string } | null>(null);
  const done = got.length === step.targets.length;
  const reach = useMemo(() => (done ? [] : pieceMoves(step.piece as LonePiece, at, step.blocked)), [step, at, done]);

  function tap(square: string) {
    if (done || !reach.includes(square)) return;
    const count = jumps + 1;
    setJumps(count);
    setLast({ from: at, to: square });
    setAt(square);
    if (!step.targets.includes(square) || got.includes(square)) return;
    const now = [...got, square];
    setGot(now);
    if (now.length === step.targets.length) {
      const extra = collectMistakes(count, step.par);
      if (extra) onMistake(extra);
      onDone(extra === 0);
    }
  }

  function startOver() {
    setAt(step.from);
    setGot([]);
    setJumps(0);
    setLast(null);
  }

  const styles = useMemo(() => {
    const out: Record<string, CSSProperties> = {};
    // backgroundImage, not the background shorthand: Board8 sets the square's backgroundColor, and React warns when the two mix.
    for (const sq of reach)
      out[sq] = { backgroundImage: 'radial-gradient(circle closest-side, rgb(30 20 60 / 0.45) 28%, transparent 31%)' };
    return out;
  }, [reach]);

  const left = step.targets.filter((sq) => !got.includes(sq));
  const par = step.par;
  const collected = got.length;
  const targets = step.targets.length;
  return frame({
    text: step.text,
    feedback: done
      ? jumps <= step.par
        ? { tone: 'good', text: t`${plural(jumps, { one: 'All stars in # move. Perfect!', other: 'All stars in # moves. Perfect!' })}` }
        : {
            tone: 'info',
            text: t`${plural(jumps, { one: 'All stars in # move.', other: 'All stars in # moves.' })} ${par} is perfect: try Start over next time.`,
          }
      : null,
    board: (
      <Board8
        fen={collectFen(step.piece, at, step.blocked)}
        onSquareTap={tap}
        squareStyles={styles}
        lastMove={last}
        arrows={last ? [{ startSquare: last.from, endSquare: last.to, color: TINT.cyan! }] : []}
        overlay={<TargetStars squares={left} />}
        reserve={reserve}
        sounds={false}
      />
    ),
    panel: (
      <>
        <Panel className="flex flex-row items-center justify-center gap-3 p-2 lg:flex-col lg:gap-1 lg:p-3">
          <span className="arcade-label text-xs text-muted-foreground">
            <Trans>Stars</Trans>
          </span>
          <Stars value={got.length} max={step.targets.length} size="lg" />
          <span className="text-xs font-bold text-muted-foreground">
            <Trans>
              {collected} of {targets} collected
            </Trans>
          </span>
        </Panel>
        <Panel className="flex flex-col items-center gap-0.5 p-3 max-lg:hidden">
          <span className="arcade-label text-xs text-muted-foreground">
            <Trans>Moves</Trans>
          </span>
          <span className="arcade-title text-4xl">{jumps}</span>
          <span className="text-xs font-bold text-muted-foreground">
            <Trans>{par} is perfect</Trans>
          </span>
        </Panel>
        {!done && (
          <Button variant="secondary" onClick={startOver} className="w-full">
            <RotateCcw /> <Trans>Start over</Trans>
          </Button>
        )}
      </>
    ),
  });
}

/** Gold stars on the squares still to collect, drawn over the board squares. */
function TargetStars({ squares }: { squares: readonly string[] }) {
  const flipped = useBoardFlipped();
  return (
    <div className="pointer-events-none absolute inset-0">
      {squares.map((sq) => {
        const p = squareXY(sq, flipped ? 'black' : 'white');
        if (!p) return null;
        return (
          <svg
            key={sq}
            viewBox="0 0 24 24"
            aria-hidden
            className="absolute"
            style={{ left: `${p.x * 12.5 + 2.5}%`, top: `${p.y * 12.5 + 2.5}%`, width: '7.5%', height: '7.5%' }}
          >
            <path
              d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"
              fill="var(--star)"
              stroke="var(--ink)"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
    </div>
  );
}
