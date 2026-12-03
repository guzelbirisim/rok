import { otherSide, replayMoves, type Side, uciToMove } from '@chessdc/rules';
import { type GameRecord, type PlayerInfo, resultText } from '@chessdc/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Chess } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Eye,
  PlayCircle,
  RefreshCw,
  Repeat2,
  RotateCcw,
} from 'lucide-react';
import { motion } from 'motion/react';
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react';
import { type Arrow, Board8 } from '@/boards/Board8';
import { MoveList } from '@/boards/MoveList';
import { playerVisual } from '@/features/games/players';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { type Opening, useOpening } from '@/lib/openings/openings';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { HelpSheet, InfoHint, Term } from '@/ui/kit';
import { EmptyState } from '@/ui/kit/EmptyState';
import type { HelpStep } from '@/ui/kit/HelpSheet';
import { Illustration } from '@/ui/kit/Illustration';
import { PlayerCard } from '@/ui/kit/PlayerChip';
import { Progress } from '@/ui/progress';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { betterMoveText, type Classification, type MoveReview, reviewMoves, type SideSummary, summarize } from './analysis';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { CLASSIFICATION, isError, isKeyMoment, SUMMARY_ORDER } from './labels';
import { ANALYSIS_DEPTH, useGameAnalysis } from './useGameAnalysis';

const BEST_ARROW = 'rgb(108 198 68 / 0.9)';
/** Header strip, two player rows, the step buttons and gaps around the board. */
const BOARD_RESERVE = 260;

/** /games/$id/review: engine analysis of a stored game. */
export function ReviewPage({ id }: { id: string }) {
  const trpc = useTRPC();
  const query = useQuery(trpc.games.get.queryOptions({ id }));
  if (query.isPending) return <ReviewSkeleton />;
  if (query.isError) {
    return (
      <EmptyState
        illustration="dizzyFace"
        title="Couldn't open this game"
        description={errorMessage(query.error)}
        action={
          <Button asChild>
            <Link to="/games">Your games</Link>
          </Button>
        }
      />
    );
  }
  return <Review game={query.data} />;
}

function ReviewSkeleton() {
  return (
    <div className="grid gap-4 pt-2 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Skeleton className="mx-auto aspect-square w-full max-w-[min(100%,calc(100dvh-260px))] rounded-2xl" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-32 rounded-3xl" />
        <Skeleton className="h-48 rounded-3xl" />
      </div>
    </div>
  );
}

function sanOf(fen: string, uci: string): string {
  return new Chess(fen).move(uciToMove(uci)).san;
}

function arrow(uci: string, color: string): Arrow {
  return { startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color };
}

/** The side the signed-in user played, or White for games they didn't play in. */
function viewerSide(game: GameRecord, userId: string | undefined): Side {
  const plays = (p: PlayerInfo) => p.kind === 'user' && p.user.id === userId;
  return plays(game.black) && !plays(game.white) ? 'black' : 'white';
}

function Review({ game }: { game: GameRecord }) {
  const userId = useSession((s) => s.user?.id);
  const steps = useMemo(() => replayMoves(game.initialFen, game.moves).steps, [game]);
  const fens = useMemo(() => [game.initialFen, ...steps.map((s) => s.fen)], [game, steps]);
  const [, turnField, , , , fullmoveField] = game.initialFen.split(' ');
  const firstMover: Side = turnField === 'b' ? 'black' : 'white';
  const firstMoveNumber = Number(fullmoveField) || 1;

  const opening = useOpening(fens);
  const analysis = useGameAnalysis(game);
  const reviews = useMemo(
    () =>
      reviewMoves(game.moves, firstMover, analysis.evals, {
        fens,
        // Moves up to the deepest named opening position count as theory.
        inBook: (i) => opening !== null && i < opening.ply,
      }),
    [game.moves, firstMover, analysis.evals, fens, opening],
  );
  const summary = useMemo(() => ({ white: summarize(reviews, 'white'), black: summarize(reviews, 'black') }), [reviews]);

  const last = steps.length;
  const [ply, setPly] = useState(last);
  const [flipped, setFlipped] = useState(false);
  const mySide = viewerSide(game, userId);
  const orientation = flipped ? otherSide(mySide) : mySide;
  const go = (p: number) => setPly(Math.max(0, Math.min(last, p)));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const keys: Record<string, number> = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: last };
      const next = keys[e.key];
      if (next === undefined) return;
      e.preventDefault();
      setPly(Math.max(0, Math.min(last, next)));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ply, last]);

  const moveLabel = (i: number) => {
    const color = i % 2 === 0 ? firstMover : otherSide(firstMover);
    const number = firstMoveNumber + Math.floor((i + (firstMover === 'black' ? 1 : 0)) / 2);
    return `${number}${color === 'white' ? '.' : '...'} ${steps[i]?.san ?? ''}`;
  };
  const better = (i: number) => {
    const before = analysis.evals[i];
    return before?.best ? betterMoveText(sanOf(fens[i]!, before.best), before.eval) : null;
  };

  const here = analysis.evals[ply];
  const lastStep = steps[ply - 1];
  const lastReview = ply > 0 ? (reviews[ply - 1] ?? null) : null;
  // Standing before a mistake: show what was played and what the engine wanted instead.
  const nextReview = reviews[ply] ?? null;
  const upcomingError = nextReview && isError(nextReview.classification) ? nextReview : null;
  const arrows: Arrow[] = [];
  if (here?.best && ply < last) arrows.push(arrow(here.best, BEST_ARROW));
  if (upcomingError) arrows.push(arrow(upcomingError.uci, `${CLASSIFICATION[upcomingError.classification].color}d9`));
  const squareStyles: Record<string, CSSProperties> = {};
  if (lastStep && lastReview) {
    squareStyles[lastStep.to] = { boxShadow: `inset 0 0 0 4px ${CLASSIFICATION[lastReview.classification].color}` };
  }

  const top = orientation === 'white' ? 'black' : 'white';
  const bottom = otherSide(top);
  const moments = reviews.filter((r): r is MoveReview => r !== null && isKeyMoment(r.classification));

  return (
    <div className="flex flex-col gap-4 pt-2 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <section className="flex min-w-0 flex-col gap-2">
        <ReviewPlayer player={game[top]} side={top} summary={summary[top]} done={analysis.status === 'done'} />
        <div className="flex items-stretch justify-center gap-2">
          <EvalBar ev={here?.eval} orientation={orientation} />
          <Board8
            fen={fens[ply]!}
            orientation={orientation}
            lastMove={lastStep ?? null}
            arrows={arrows}
            squareStyles={squareStyles}
            reserve={BOARD_RESERVE}
            className="mx-0 max-w-[calc(100%-2rem)]"
          />
        </div>
        <ReviewPlayer player={game[bottom]} side={bottom} summary={summary[bottom]} done={analysis.status === 'done'} />
        <StepButtons ply={ply} last={last} go={go} onFlip={() => setFlipped(!flipped)} />
      </section>

      <aside className="flex min-w-0 flex-col gap-4">
        <CoachCard
          ply={ply}
          title={ply > 0 ? moveLabel(ply - 1) : ''}
          review={lastReview}
          better={lastReview && lastReview.classification !== 'best' ? better(ply - 1) : null}
          upcoming={upcomingError}
          onShow={() => go(ply - 1)}
        />
        <Card className="gap-3 p-4">
          <GameHeader game={game} opening={opening} />
          <AnalysisProgress
            done={analysis.done}
            total={analysis.total}
            status={analysis.status}
            error={analysis.error}
            retry={analysis.retry}
          />
          <div className="-mb-1 flex items-center gap-2">
            <span className="font-display font-semibold">Who was winning</span>
            <InfoHint title="The graph">
              White's chances over the whole game: higher is better for White, lower is better for Black. Dots mark the big moments. Tap
              anywhere on it to jump there.
            </InfoHint>
          </div>
          <EvalGraph evals={analysis.evals} reviews={reviews} ply={ply} onSelect={go} />
        </Card>
        <SummaryCard game={game} summary={summary} running={analysis.status === 'running'} />
        {moments.length > 0 && (
          <Card className="gap-2 p-4">
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
              Key moments
              <InfoHint title="Show me">
                Show me jumps to the position before that move. The green arrow is the computer's best move, and the colored arrow is what
                was played.
              </InfoHint>
            </h3>
            <ul className="flex flex-col gap-1.5">
              {moments.map((r) => (
                <KeyMoment
                  key={r.index}
                  title={moveLabel(r.index)}
                  review={r}
                  detail={isError(r.classification) ? better(r.index) : CLASSIFICATION[r.classification].blurb}
                  onShow={() => go(isError(r.classification) ? r.index : r.index + 1)}
                />
              ))}
            </ul>
          </Card>
        )}
        {analysis.status === 'done' && last > 0 && !moments.some((m) => isError(m.classification)) && (
          <Card className="flex-row items-center gap-3 p-4">
            <Illustration name="sparkles" className="size-10" />
            <span className="font-semibold">No mistakes at all. Clean game!</span>
          </Card>
        )}
        <Card className="gap-0 p-1">
          <MoveList
            sans={steps.map((s) => s.san)}
            current={ply - 1}
            onSelect={(i) => go(i + 1)}
            blackFirst={firstMover === 'black'}
            firstMoveNumber={firstMoveNumber}
            annotation={(i) => <MoveBadge review={reviews[i] ?? null} />}
            className="max-h-80"
          />
        </Card>
        <p className="text-xs text-muted-foreground">Accuracy uses Lichess's formula, averaged per player. Depth {ANALYSIS_DEPTH}.</p>
        <EngineCredit />
      </aside>
    </div>
  );
}

function ReviewPlayer({ player, side, summary, done }: { player: PlayerInfo; side: Side; summary: SideSummary; done: boolean }) {
  const visual = playerVisual(player);
  return (
    <PlayerCard
      user={visual}
      color={side}
      subtitle={visual.detail}
      className="py-1.5"
      clock={summary.accuracy !== null && done ? <AccuracyRing value={summary.accuracy} size="sm" /> : undefined}
    />
  );
}

function accuracyColor(value: number): string {
  if (value >= 85) return 'var(--candy-green)';
  if (value >= 70) return 'var(--candy-sky)';
  if (value >= 50) return 'var(--candy-yellow)';
  return 'var(--candy-coral)';
}

/** Accuracy as a colored ring with the number inside. */
function AccuracyRing({ value, size = 'md' }: { value: number; size?: 'sm' | 'md' }) {
  const color = accuracyColor(value);
  return (
    <span
      role="img"
      aria-label={`Accuracy ${Math.round(value)}%`}
      className={cn('grid shrink-0 place-items-center rounded-full', size === 'sm' ? 'size-11' : 'size-16')}
      style={{ background: `conic-gradient(${color} ${value * 3.6}deg, rgb(255 255 255 / 0.1) 0deg)` }}
    >
      <span
        className={cn(
          'grid place-items-center rounded-full bg-card font-display font-bold tabular-nums',
          size === 'sm' ? 'size-8 text-sm' : 'size-12 text-lg',
        )}
      >
        {Math.round(value)}
      </span>
    </span>
  );
}

function StepButtons({ ply, last, go, onFlip }: { ply: number; last: number; go: (p: number) => void; onFlip: () => void }) {
  return (
    <div className="flex items-center justify-center gap-2">
      <Tip label="Start">
        <Button size="icon-sm" variant="secondary" onClick={() => go(0)} disabled={ply === 0} aria-label="First move">
          <ChevronFirst />
        </Button>
      </Tip>
      <Button size="icon" variant="secondary" onClick={() => go(ply - 1)} disabled={ply === 0} aria-label="Previous move">
        <ChevronLeft />
      </Button>
      <Button size="icon" variant="secondary" onClick={() => go(ply + 1)} disabled={ply === last} aria-label="Next move">
        <ChevronRight />
      </Button>
      <Tip label="End">
        <Button size="icon-sm" variant="secondary" onClick={() => go(last)} disabled={ply === last} aria-label="Last move">
          <ChevronLast />
        </Button>
      </Tip>
      <Tip label="Flip board">
        <Button size="icon-sm" variant="ghost" onClick={onFlip} aria-label="Flip board">
          <Repeat2 />
        </Button>
      </Tip>
      <InfoHint title="The bar next to the board">
        It shows who is winning, called the <Term id="eval">eval</Term>. +2.5 means White is ahead by about two and a half pawns, -1.0 means
        Black is ahead by one pawn, and M3 means a checkmate in 3 moves.
      </InfoHint>
    </div>
  );
}

/** Big round badge for a classification. */
function ClassBadge({ classification, size = 'md' }: { classification: Classification; size?: 'sm' | 'md' }) {
  const style = CLASSIFICATION[classification];
  return (
    <span
      className={cn('grid shrink-0 place-items-center rounded-full text-white', size === 'md' ? 'size-12' : 'size-8')}
      style={{ backgroundColor: style.color, boxShadow: `0 3px 0 color-mix(in oklab, ${style.color} 55%, black)` }}
    >
      <style.Icon className={size === 'md' ? 'size-7' : 'size-4.5'} strokeWidth={2.5} />
    </span>
  );
}

function CoachCard({
  ply,
  title,
  review,
  better,
  upcoming,
  onShow,
}: {
  ply: number;
  title: string;
  review: MoveReview | null;
  better: string | null;
  upcoming: MoveReview | null;
  onShow: () => void;
}) {
  let body: ReactNode;
  if (ply === 0) {
    body = (
      <>
        <Illustration name="brain" className="size-12 shrink-0" float />
        <div className="flex flex-col">
          <span className="font-display text-lg font-semibold">Let's look at this game!</span>
          <span className="text-sm text-muted-foreground">Step through it or tap the graph.</span>
        </div>
      </>
    );
  } else if (!review) {
    body = (
      <>
        <Illustration name="hourglass" className="size-12 shrink-0 animate-wiggle" />
        <div className="flex flex-col">
          <span className="font-display text-lg font-semibold">{title}</span>
          <span className="text-sm text-muted-foreground">Thinking about this one...</span>
        </div>
      </>
    );
  } else {
    const style = CLASSIFICATION[review.classification];
    body = (
      <>
        <ClassBadge classification={review.classification} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-display text-lg leading-tight font-semibold">
            {title} <span style={{ color: style.color }}>{style.label}</span>
          </span>
          <span className="text-sm text-muted-foreground">{better ?? style.blurb}</span>
          {isError(review.classification) && (
            <Button size="sm" variant="secondary" className="mt-1 self-start" onClick={onShow}>
              <Eye /> Show me
            </Button>
          )}
        </div>
      </>
    );
  }
  return (
    <motion.div key={ply} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
      <Card className="flex-row items-start gap-3 p-4" aria-live="polite">
        {body}
      </Card>
      {upcoming && (
        <p className="mt-2 flex items-center gap-2 px-2 text-sm text-muted-foreground">
          <span className="inline-block h-1.5 w-5 rounded-full" style={{ backgroundColor: BEST_ARROW }} /> best move
          <span
            className="ml-2 inline-block h-1.5 w-5 rounded-full"
            style={{ backgroundColor: CLASSIFICATION[upcoming.classification].color }}
          />{' '}
          what was played
        </p>
      )}
    </motion.div>
  );
}

function GameHeader({ game, opening }: { game: GameRecord; opening: Opening | null }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="line-clamp-2 min-w-0 flex-1 font-display text-base leading-tight font-semibold">{resultText(game)}</span>
        <Button size="sm" variant="ghost" asChild>
          <Link to="/games/$id" params={{ id: game.id }}>
            <PlayCircle /> Replay
          </Link>
        </Button>
      </div>
      {opening && (
        <span className="truncate text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{opening.name}</span> {opening.eco}
        </span>
      )}
    </div>
  );
}

function AnalysisProgress({
  done,
  total,
  status,
  error,
  retry,
}: {
  done: number;
  total: number;
  status: 'running' | 'done' | 'error';
  error: string | null;
  retry: () => void;
}) {
  if (status === 'done') return null;
  if (status === 'error') {
    return (
      <div className="flex items-center gap-2 rounded-2xl bg-destructive/15 p-2 pl-3">
        <span className="min-w-0 flex-1 text-sm">Analysis stopped: {error}</span>
        <Button size="sm" variant="secondary" onClick={retry}>
          <RotateCcw /> Retry
        </Button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <RefreshCw className="size-4 shrink-0 animate-spin text-candy-grape" aria-hidden />
      <Progress value={(done / total) * 100} indicatorClassName="bg-candy-grape" className="flex-1" />
      <span className="font-display text-sm font-semibold tabular-nums text-muted-foreground">
        {done}/{total}
      </span>
    </div>
  );
}

function SummaryCard({ game, summary, running }: { game: GameRecord; summary: Record<Side, SideSummary>; running: boolean }) {
  const shown = SUMMARY_ORDER.filter((c) => summary.white.counts[c] + summary.black.counts[c] > 0);
  return (
    <Card className="gap-3 p-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {(['white', 'black'] as const).map((side, i) => {
          const visual = playerVisual(game[side]);
          const accuracy = summary[side].accuracy;
          return (
            <div key={side} className={cn('flex flex-col items-center gap-1 text-center', i === 1 && 'col-start-3')}>
              {accuracy === null ? (
                <span className="grid size-16 place-items-center rounded-full bg-white/8 font-display text-muted-foreground">-</span>
              ) : (
                <AccuracyRing value={accuracy} />
              )}
              <span className="max-w-full truncate text-sm font-semibold">{visual.name}</span>
            </div>
          );
        })}
        <span className="col-start-2 row-start-1 flex flex-col items-center gap-1 font-display text-sm font-semibold text-muted-foreground">
          Accuracy
          <InfoHint title="Accuracy">
            How close the moves were to the computer's best, from 0 to 100. Around 90 is excellent, 70 is a solid game.
          </InfoHint>
        </span>
      </div>
      {shown.length > 0 && (
        <ul className="flex flex-col gap-1">
          {shown.map((c) => {
            const style = CLASSIFICATION[c];
            return (
              <li key={c} className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center gap-2 rounded-xl px-1 py-0.5 odd:bg-white/3">
                <span className="text-center font-display text-lg font-bold tabular-nums">{summary.white.counts[c]}</span>
                <span className="flex items-center justify-center gap-2 text-sm font-semibold" style={{ color: style.color }}>
                  <ClassBadge classification={c} size="sm" />
                  <span className="w-20">{style.label}</span>
                </span>
                <span className="text-center font-display text-lg font-bold tabular-nums">{summary.black.counts[c]}</span>
              </li>
            );
          })}
        </ul>
      )}
      {running && <span className="text-xs text-muted-foreground">So far. Still analyzing.</span>}
      <BadgeLegend />
    </Card>
  );
}

const LEGEND_STEPS: HelpStep[] = SUMMARY_ORDER.map((c) => ({
  icon: <ClassBadge classification={c} />,
  title: CLASSIFICATION[c].label,
  text: CLASSIFICATION[c].explain,
}));

/** "What do the badges mean?": every move badge with its icon and a plain explanation. */
function BadgeLegend() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" className="self-center" onClick={() => setOpen(true)}>
        <CircleHelp /> What do the badges mean?
      </Button>
      <HelpSheet
        open={open}
        onOpenChange={setOpen}
        title="Move badges"
        illustration="sparkles"
        intro="The computer gives every move a badge, from Brilliant down to Blunder."
        steps={LEGEND_STEPS}
      />
    </>
  );
}

function KeyMoment({ title, review, detail, onShow }: { title: string; review: MoveReview; detail: string | null; onShow: () => void }) {
  const style = CLASSIFICATION[review.classification];
  return (
    <li className="flex items-center gap-2.5 rounded-2xl p-1.5 hover:bg-white/4">
      <ClassBadge classification={review.classification} size="sm" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">
          {title} <span style={{ color: style.color }}>{style.label}</span>
        </span>
        {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
      </div>
      <Button size="sm" variant="secondary" onClick={onShow}>
        <Eye /> Show
      </Button>
    </li>
  );
}

/** Small colored badge before an analyzed move in the move list. */
function MoveBadge({ review }: { review: MoveReview | null }) {
  if (!review) return null;
  const style = CLASSIFICATION[review.classification];
  return (
    <span
      role="img"
      aria-label={style.label}
      title={style.label}
      className="grid size-4.5 shrink-0 place-items-center rounded-full text-white"
      style={{ backgroundColor: style.color }}
    >
      <style.Icon className="size-3" strokeWidth={3} />
    </span>
  );
}
