import { type MoveInput, moveToUci, START_FEN } from '@rok/rules';
import type { CourseView, OpeningCourseId } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Chess } from 'chess.js';
import { ArrowLeft, BookOpen, Check, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type Arrow, Board8 } from '@/boards/Board8';
import { LoadError } from '@/features/games/LoadError';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { HrefLink } from '@/ui/kit/HrefLink';
import { InfoHint, Term } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { Skeleton } from '@/ui/skeleton';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import {
  ARROW_COLORS,
  judgeCourseMove,
  moveChips,
  nextOwnPly,
  offBookText,
  otherMoveText,
  POPULAR_COLORS,
  popularRows,
  quizStars,
  type TrainerMode,
} from './trainer';
import { useMoveCheck } from './useMoveCheck';

const BOARD_RESERVE = 150;
const REPLY_MS = 550;

type Feedback = { tone: 'good' | 'bad' | 'info'; text: string } | null;

/** The opening trainer (canvas 06): learn a course move by move with its explanations, then quiz yourself on it. */
export function CourseTrainer({ courseId }: { courseId: OpeningCourseId }) {
  const trpc = useTRPC();
  const course = useQuery(trpc.learn.openings.course.queryOptions({ id: courseId }));
  if (course.isPending) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  if (course.isError) return <LoadError error={course.error} notFoundTitle="Course not found" onRetry={() => void course.refetch()} />;
  return <Trainer key={courseId} course={course.data} />;
}

function Trainer({ course }: { course: CourseView }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const checkMove = useMoveCheck();
  const compact = useIsCompact();
  const steps = course.steps;
  const [mode, setMode] = useState<TrainerMode>('learn');
  const [ply, setPly] = useState(0);
  // Stockfish answers after a moment; its verdict only shows if the player is still on that move.
  const plyRef = useRef(ply);
  plyRef.current = ply;
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [mistakes, setMistakes] = useState(0);
  const [missed, setMissed] = useState<ReadonlySet<number>>(new Set());
  const [shake, setShake] = useState(0);
  const [stars, setStars] = useState<number | null>(null);

  const courseKey = trpc.learn.openings.course.queryKey({ id: course.id });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: courseKey });
    void queryClient.invalidateQueries({ queryKey: trpc.learn.openings.courses.queryKey() });
  };
  const quiz = useMutation(trpc.learn.openings.quiz.mutationOptions({ onSuccess: refresh }));
  const record = useMutation(
    trpc.learn.record.mutationOptions({
      onSuccess: (data) => {
        queryClient.setQueryData(trpc.learn.overview.queryKey(), data);
        refresh();
      },
    }),
  );
  const addLine = useMutation(
    trpc.learn.repertoire.addLine.mutationOptions({
      onSuccess: (data) => {
        queryClient.setQueryData(trpc.learn.repertoire.get.queryKey(), data);
        refresh();
      },
    }),
  );

  // fens[i]: the position before steps[i]; fens[steps.length] is the end.
  const fens = useMemo(() => {
    const chess = new Chess(START_FEN);
    const list = [chess.fen()];
    for (const s of steps) {
      chess.move({ from: s.uci.slice(0, 2), to: s.uci.slice(2, 4), promotion: s.uci[4] });
      list.push(chess.fen());
    }
    return list;
  }, [steps]);

  const finished = ply >= steps.length;
  const step = steps[ply];
  // The opponent's replies play themselves.
  useEffect(() => {
    if (!step || step.own) return;
    const timer = setTimeout(() => setPly((p) => p + 1), REPLY_MS);
    return () => clearTimeout(timer);
  }, [step]);

  function restart(next: TrainerMode) {
    setMode(next);
    if (next === 'quiz') track('openings', { course: course.id, result: 'started' });
    setPly(0);
    setFeedback(null);
    setMistakes(0);
    setMissed(new Set());
    setStars(null);
  }

  function advance() {
    const next = ply + 1;
    setPly(next);
    if (next < steps.length) return;
    if (mode === 'quiz') {
      const earned = quizStars(mistakes);
      setStars(earned);
      track('openings', { course: course.id, result: 'passed' });
      record.mutate({ item: `opening/${course.id}`, outcome: 'pass', stars: earned });
    }
  }

  function onMove(move: MoveInput): boolean {
    if (!step?.own) return false;
    const uci = moveToUci(move);
    const verdict = judgeCourseMove(step, uci);
    if (verdict.kind === 'right') {
      if (mode === 'quiz' && !missed.has(ply)) quiz.mutate({ course: course.id, ply, correct: true });
      setFeedback({ tone: 'good', text: mode === 'quiz' ? `Right! [[${step.san}]].` : `Yes, [[${step.san}]].` });
      advance();
      return true;
    }
    setShake((n) => n + 1);
    if (mode === 'quiz' && !missed.has(ply)) {
      setMissed(new Set(missed).add(ply));
      setMistakes((n) => n + 1);
      quiz.mutate({ course: course.id, ply, correct: false });
    }
    if (verdict.kind === 'other') {
      setFeedback({ tone: 'info', text: otherMoveText(verdict, step) });
      return false;
    }
    const fen = fens[ply] as string;
    const san = new Chess(fen).move(move).san;
    setFeedback({ tone: 'info', text: `[[${san}]] isn't a common move here. Stockfish is taking a look…` });
    const at = ply;
    void checkMove(fen, uci).then((drop) => {
      if (drop === null) return;
      if (plyRef.current === at) setFeedback({ tone: drop >= 8 ? 'bad' : 'info', text: offBookText(san, drop, step.san) });
    });
    return false;
  }

  const ownMoves = steps.filter((s) => s.own);
  const shownStep = step?.own ? step : steps[nextOwnPly(steps, ply)];
  const rows = shownStep ? popularRows(shownStep) : [];
  const showArrows = mode === 'learn' || missed.has(ply);
  const arrows: Arrow[] =
    step?.own && showArrows
      ? rows
          .filter((r) => mode === 'learn' || r.course)
          .map((r) => ({ startSquare: r.uci.slice(0, 2), endSquare: r.uci.slice(2, 4), color: ARROW_COLORS[r.color] ?? ARROW_COLORS[0] }))
          .reverse()
      : [];
  const last = ply > 0 ? steps[ply - 1] : null;
  const moveText = mode === 'quiz' ? 'Your move. What does this course play here?' : (step?.own && step.text) || '';
  const learnedLabel = `${course.learned} of ${course.ownMoves} moves learned`;

  const compactText = finished
    ? 'Line done!'
    : mode === 'quiz'
      ? `Quiz: find ${step?.number ?? ''}?`
      : step?.own
        ? `Play [[${step.san}]] (${step.number})`
        : 'Their reply…';
  const prompt = compact ? (
    <p className="font-bold">
      <RichText text={compactText} />
    </p>
  ) : (
    <div className="flex min-h-0 flex-col gap-3">
      <ul className="flex flex-wrap gap-1.5" aria-label="Moves so far">
        {moveChips(steps, Math.min(ply, steps.length)).map((c) => (
          <li key={c.key}>
            <Chip tint={c.current ? 'primary' : undefined} className={cn('text-xs', !c.current && 'text-foreground')}>
              {c.label}
            </Chip>
          </li>
        ))}
      </ul>
      <CoachBubble key={shake} className={cn(shake > 0 && feedback?.tone !== 'good' && 'animate-board-shake')}>
        {finished ? (
          <RichText
            text={
              mode === 'quiz'
                ? 'Quiz done! Moves you get right on two different days count as *learned*.'
                : 'That\u2019s the whole line. Now hide the hints and *quiz yourself* on it.'
            }
          />
        ) : (
          <>
            {moveText && <RichText text={moveText} />}
            {feedback && (
              <p
                className={cn(
                  'mt-2 text-sm',
                  feedback.tone === 'good' && 'text-primary',
                  feedback.tone === 'bad' && 'text-destructive',
                  feedback.tone === 'info' && 'text-muted-foreground',
                )}
              >
                <RichText text={feedback.text} />
              </p>
            )}
          </>
        )}
      </CoachBubble>
      <Button asChild variant="quiet" size="sm" className="self-start">
        <HrefLink href="/learn/openings">
          <ArrowLeft /> All openings
        </HrefLink>
      </Button>
    </div>
  );

  const panel = (
    <>
      {!finished && rows.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="arcade-label flex items-center gap-1 text-sm text-accent">
            Popular here
            <InfoHint title="Popular here">
              What players rated 1800 and up on Lichess chose in this position. The course move is first.
            </InfoHint>
          </h2>
          <ul className="flex flex-col gap-2 [@media(max-height:639px)]:gap-1.5">
            {rows.map((r) =>
              mode === 'quiz' && !r.course && !missed.has(ply) ? null : (
                // Short windows (Discord focused view in a call) show three rows so the buttons below stay visible.
                <li key={r.uci} className={cn(r.color >= 3 && '[@media(max-height:639px)]:hidden')}>
                  <Panel
                    glow={r.course ? 'primary' : undefined}
                    className="flex items-center gap-2.5 px-3 py-2 [@media(max-height:639px)]:py-1.5"
                  >
                    <span className="size-3.5 shrink-0 rounded-[4px] border-2 border-ink" style={{ background: POPULAR_COLORS[r.color] }} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center justify-between gap-2">
                        <span className="arcade-label text-base leading-tight">
                          {mode === 'quiz' && r.course && !missed.has(ply) ? '?' : r.san}
                        </span>
                        {r.course ? (
                          <Chip tint="primary" className="py-0.5">
                            {shownStep?.learned ? 'Learned' : 'Learning'}
                          </Chip>
                        ) : (
                          r.share > 0 && <span className="text-xs font-bold text-muted-foreground">{r.share}%</span>
                        )}
                      </span>
                      {!(mode === 'quiz' && r.course && !missed.has(ply)) && (
                        <span className="truncate text-xs font-extrabold text-muted-foreground">{r.name ?? 'Unnamed line'}</span>
                      )}
                    </span>
                  </Panel>
                </li>
              ),
            )}
          </ul>
        </section>
      )}
      <Panel className="flex flex-col gap-2 p-3">
        <span className="flex items-baseline justify-between gap-2">
          <span className="arcade-label truncate text-xs text-muted-foreground">{course.title.replace(/^The /, '')}</span>
          <span className="shrink-0 text-xs font-extrabold text-muted-foreground">{learnedLabel}</span>
        </span>
        <Meter value={course.learned} max={course.ownMoves} label={learnedLabel} size="sm" />
        {finished && stars !== null && <Stars value={stars} size="md" animate className="self-center" />}
      </Panel>
      {mode === 'learn' ? (
        <Button size="lg" onClick={() => restart('quiz')}>
          Quiz me on it
        </Button>
      ) : (
        <Button size="lg" variant={finished ? 'primary' : 'secondary'} onClick={() => restart(finished ? 'quiz' : 'learn')}>
          {finished ? (
            <>
              <RotateCcw /> Quiz again
            </>
          ) : (
            <>
              <BookOpen /> Back to learning
            </>
          )}
        </Button>
      )}
      {finished && mode === 'learn' && (
        <Button variant="secondary" onClick={() => restart('learn')}>
          <RotateCcw /> Play the line again
        </Button>
      )}
      {course.inRepertoire ? (
        <Button asChild variant="secondary">
          <HrefLink href="/learn/repertoire">
            <Check /> In your repertoire
          </HrefLink>
        </Button>
      ) : (
        <div className="flex flex-col gap-1">
          <Button variant="secondary" disabled={addLine.isPending} onClick={() => addLine.mutate({ kind: 'course', course: course.id })}>
            <Plus /> Add to my repertoire
          </Button>
          <span className="text-xs font-bold text-muted-foreground [@media(max-height:639px)]:hidden">
            Your <Term id="repertoire">repertoire</Term> brings these positions back for short reviews.
          </span>
        </div>
      )}
    </>
  );

  const ownIndex = step ? ownMoves.indexOf(step) : -1;
  return (
    <LearnBoardLayout
      eyebrow={mode === 'quiz' ? 'Opening trainer · quiz' : 'Opening trainer'}
      title={course.title}
      summary={`${course.title}${ownIndex >= 0 ? `, move ${ownIndex + 1} of ${ownMoves.length}` : ''}`}
      prompt={prompt}
      board={
        <Board8
          fen={fens[Math.min(ply, steps.length)] as string}
          orientation={course.color}
          movable={!finished && step?.own ? course.color : null}
          onMove={onMove}
          lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null}
          arrows={arrows}
          reserve={compact ? 16 : BOARD_RESERVE}
          sounds
        />
      }
      panel={panel}
    />
  );
}
