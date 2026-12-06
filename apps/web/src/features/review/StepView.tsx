import { Trans, useLingui } from '@lingui/react/macro';
import { formatEval, otherSide } from '@rok/rules';
import { ArrowLeft, FlaskConical, ListOrdered, Play, Target } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { type Arrow, Board8 } from '@/boards/Board8';
import { railsFor, useCaptureTrays } from '@/boards/captureTrays';
import { GameFrame } from '@/boards/GameFrame';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/ui/drawer';
import { GLOSSARY, Illustration, InfoHint, Meter, Panel, Term, type Tint } from '@/ui/kit';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { BEST_ARROW, CLASSIFICATION, ERROR_GLOW, PLAYED_ARROW } from './labels';
import { isError, lineMoves, moveNumber, nextErrorPly } from './model';
import { ArrowLegend, ClassBadge, EvalHint, OriginChip, PINK_BUTTON, SquareBadge, StepButtons, WithSan, WRAPPING } from './parts';
import type { ReviewSearch } from './search';
import { Timeline } from './Timeline';
import type { ReviewModel } from './useReview';

export const WIDE = '(min-width: 1024px)';

/** The actions row's buttons: labels wrap instead of pushing the side column sideways; px-3 keeps short ones on one line. */
const WRAPPING_BUTTON = cn(WRAPPING, 'min-h-11 px-3');

/** The long label where each of the two buttons in the row has room for it (container query), the short one otherwise. */
function RoomyLabel({ long, short }: { long: ReactNode; short: ReactNode }) {
  return (
    <>
      <span className="@[24rem]:hidden">{short}</span>
      <span className="hidden @[24rem]:inline">{long}</span>
    </>
  );
}

interface Props {
  model: ReviewModel;
  ply: number;
  go: (search: ReviewSearch, replace?: boolean) => void;
}

/** Arrow keys, Home and End move through the game. */
export function useStepKeys(ply: number, last: number, setPly: (p: number) => void): void {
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
  }, [ply, last, setPly]);
}

/** Screen 21 (and 34 on phones): every move with its badge, arrows, explanation, the graph and the timeline. */
export function StepView({ model, ply, go }: Props) {
  const { t } = useLingui();
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const [flipped, setFlipped] = useState(false);
  const [movesOpen, setMovesOpen] = useState(false);
  const { game, analysis, reviews, steps, fens, last, mySide } = model;
  const setPly = (p: number) => go({ view: 'step', ply: Math.max(0, Math.min(last, p)) }, true);
  useStepKeys(ply, last, setPly);
  // Stepping never animates: the rails just follow the shown move.
  const { trays } = useCaptureTrays(game.initialFen, game.moves, { shownPly: ply - 1 });

  const orientation = flipped ? otherSide(mySide) : mySide;
  const rails = railsFor(trays, orientation);
  const index = ply - 1;
  const step = steps[index];
  const review = index >= 0 ? (reviews[index] ?? null) : null;
  const error = review && isError(review.classification) ? review : null;
  const before = index >= 0 ? analysis.evals[index] : undefined;
  const explained = error ? model.explain(index) : null;
  const number = (i: number) => moveNumber(i, model.firstMover, model.firstMoveNumber);
  const moveAt = number(index);
  const moves = number(last - 1);
  const where = ply === 0 ? t({ message: 'Start', context: 'replay' }) : t`Move ${moveAt} of ${moves}`;

  const arrows: Arrow[] = [];
  if (error && step) {
    if (before?.best) arrows.push({ startSquare: before.best.slice(0, 2), endSquare: before.best.slice(2, 4), color: BEST_ARROW });
    arrows.push({ startSquare: step.from, endSquare: step.to, color: PLAYED_ARROW });
  }
  const shake = review?.classification === 'blunder';
  const board = (
    <Board8
      fen={fens[ply]!}
      orientation={orientation}
      lastMove={step ?? null}
      arrows={arrows}
      marks={explained ? { circles: explained.explanation.squares } : undefined}
      overlay={step && review ? <SquareBadge square={step.to} orientation={orientation} classification={review.classification} /> : null}
      reserve={0}
      className="w-full"
    />
  );
  const nextError = nextErrorPly(reviews, mySide, ply);
  const exploreFrom = error ? index : ply;
  const canRetry = error !== null && model.isPlayer && error.color === mySide && error.classification !== 'inaccuracy';

  if (compact) {
    return (
      <GameFrame
        board={board}
        top={<span className="arcade-label text-xs text-muted-foreground">{where}</span>}
        bottom={
          review ? (
            <span className="flex items-center gap-1.5">
              <ClassBadge classification={review.classification} size="xs" />
              <span className="truncate text-sm font-bold">{t(CLASSIFICATION[review.classification].label)}</span>
            </span>
          ) : null
        }
        controls={<StepButtons ply={ply} last={last} go={setPly} size="sm" />}
      />
    );
  }

  const header = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
      <Button size="icon-sm" variant="secondary" aria-label={t`Back to the report`} onClick={() => go({ view: 'report' })}>
        <ArrowLeft />
      </Button>
      <OriginChip game={game} />
      <span className="arcade-label text-sm">{where}</span>
      {wide && canRetry && (
        <Button
          size="sm"
          variant="secondary"
          className="ml-auto"
          disabled={nextError === null}
          onClick={() => nextError !== null && setPly(nextError)}
        >
          <Target /> <Trans>Next mistake</Trans>
        </Button>
      )}
    </div>
  );
  const card = <ExplainCard model={model} ply={ply} compactCard={!wide} onPlayLine={(line) => go({ view: 'explore', ply: index, line })} />;
  // The long labels only where each button has room for them; either one may wrap to two lines (Turkish runs long).
  const actions = (
    <div className="@container grid grid-cols-2 gap-x-2 gap-y-3">
      {canRetry ? (
        <Button variant="secondary" className={cn(WRAPPING_BUTTON, PINK_BUTTON)} onClick={() => go({ view: 'retry', move: index })}>
          <Target /> <RoomyLabel long={<Trans>Retry this move</Trans>} short={<Trans>Retry</Trans>} />
        </Button>
      ) : (
        <Button
          variant="secondary"
          className={WRAPPING_BUTTON}
          disabled={nextError === null}
          onClick={() => nextError !== null && setPly(nextError)}
        >
          <Target /> <Trans>Next mistake</Trans>
        </Button>
      )}
      <Button variant="secondary" className={WRAPPING_BUTTON} onClick={() => go({ view: 'explore', ply: exploreFrom })}>
        <FlaskConical /> <RoomyLabel long={<Trans>Explore from here</Trans>} short={<Trans>Explore</Trans>} />
      </Button>
    </div>
  );
  const graph = (
    <div className="flex flex-col gap-1">
      <span className="arcade-label flex items-center gap-1.5 text-xs text-muted-foreground">
        <Trans>Who was winning</Trans>
        <InfoHint title={t`The graph`}>
          <Trans>
            White's chances over the whole game: higher is better for White, lower is better for Black. Dots mark the big moments. Tap
            anywhere on it to jump there.
          </Trans>
        </InfoHint>
      </span>
      <EvalGraph evals={analysis.evals} reviews={reviews} ply={ply} onSelect={setPly} className="[@media(max-height:640px)]:h-14" />
    </div>
  );
  const timeline = <Timeline model={model} ply={ply} onSelect={setPly} />;

  if (wide) {
    return (
      <GameFrame
        className="lg:grid-cols-[minmax(0,1fr)_minmax(20rem,32rem)]"
        board={<BoardWithBar board={board} model={model} ply={ply} orientation={orientation} shake={shake} />}
        rails={rails}
        controls={
          <>
            <StepButtons ply={ply} last={last} go={setPly} onFlip={() => setFlipped(!flipped)} />
            <EvalHint />
          </>
        }
        side={
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-1 pb-2">
            {header}
            {card}
            {actions}
            <Panel className="flex flex-col gap-3 p-3">
              {graph}
              {timeline}
            </Panel>
          </div>
        }
      />
    );
  }

  return (
    <>
      <GameFrame
        board={<BoardWithBar board={board} model={model} ply={ply} orientation={orientation} shake={shake} />}
        rails={rails}
        top={
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              {header}
              <Button size="icon-sm" variant="secondary" aria-label={t`All moves and the graph`} onClick={() => setMovesOpen(true)}>
                <ListOrdered />
              </Button>
            </div>
            <Meter value={ply} max={last} label={t`Position in the game`} size="sm" />
          </div>
        }
        bottom={
          <div className="flex flex-col gap-3">
            {card}
            {actions}
          </div>
        }
        controls={<StepButtons ply={ply} last={last} go={setPly} onFlip={() => setFlipped(!flipped)} />}
      />
      <Drawer open={movesOpen} onOpenChange={setMovesOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>
              <Trans>All moves</Trans>
            </DrawerTitle>
          </DrawerHeader>
          <div className="flex flex-col gap-4 px-4 pb-6">
            {graph}
            {timeline}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

/** Eval bar beside the board, both inside GameFrame's square; the board shakes once on a blunder. */
function BoardWithBar({
  board,
  model,
  ply,
  orientation,
  shake,
}: {
  board: ReactNode;
  model: ReviewModel;
  ply: number;
  orientation: 'white' | 'black';
  shake: boolean;
}) {
  return (
    <div className="flex size-full items-stretch gap-2">
      <EvalBar ev={model.analysis.evals[ply]?.eval} orientation={orientation} className="my-1" />
      <div key={ply} className={cn('min-w-0 flex-1 self-center', shake && 'animate-board-shake')}>
        {board}
      </div>
    </div>
  );
}

/** The explanation card: badge, "Re6 is a blunder", the eval swing, why, and the better line. */
function ExplainCard({
  model,
  ply,
  compactCard,
  onPlayLine,
}: {
  model: ReviewModel;
  ply: number;
  compactCard: boolean;
  onPlayLine: (line: string[]) => void;
}) {
  const { t, i18n } = useLingui();
  const index = ply - 1;
  const review = index >= 0 ? (model.reviews[index] ?? null) : null;
  const step = model.steps[index];

  let body: ReactNode;
  let glow: Tint | undefined;
  if (ply === 0) {
    body = (
      <div className="flex items-center gap-3">
        <Illustration name="brain" className="size-11 shrink-0" float />
        <div className="flex flex-col">
          <span className="arcade-title text-lg">
            <Trans>Let's look at this game!</Trans>
          </span>
          <span className="text-sm text-muted-foreground">
            <Trans>Step through it, or tap a tile or the graph.</Trans>
          </span>
        </div>
      </div>
    );
  } else if (!review || !step) {
    body = (
      <div className="flex items-center gap-3">
        <Illustration name="hourglass" className="size-11 shrink-0 animate-wiggle" />
        <div className="flex flex-col">
          <span className="arcade-title text-lg">
            <WithSan text={model.label(index)} san={model.steps[index]?.san ?? ''} />
          </span>
          <span className="text-sm text-muted-foreground">
            <Trans>Still checking this one...</Trans>
          </span>
        </div>
      </div>
    );
  } else {
    const style = CLASSIFICATION[review.classification];
    const error = isError(review.classification);
    const explained = error ? model.explain(index) : null;
    const before = model.analysis.evals[index];
    const after = model.analysis.evals[ply];
    const better = error && before?.best ? lineMoves(model.fens[index]!, before.pv.length ? before.pv : [before.best]) : [];
    glow = error ? ERROR_GLOW[review.classification as keyof typeof ERROR_GLOW] : undefined;
    body = (
      <div className="flex flex-col gap-2">
        <div className="flex items-start gap-3">
          <ClassBadge classification={review.classification} size={compactCard ? 'sm' : 'md'} />
          <div className="flex min-w-0 flex-col">
            <span
              className={cn('font-display leading-tight uppercase', compactCard ? 'text-lg' : 'text-2xl')}
              style={{ color: style.color }}
            >
              <WithSan text={i18n._({ ...style.verdict, values: { san: step.san } })} san={step.san} />
            </span>
            {before && after && (
              <span className="text-xs font-bold text-muted-foreground">
                {formatEval(before.eval)} → {formatEval(after.eval)}
                {explained?.copy.term && (
                  <>
                    {' · '}
                    <Term id={explained.copy.term}>{t(GLOSSARY[explained.copy.term].title).toLocaleLowerCase(i18n.locale)}</Term>
                  </>
                )}
              </span>
            )}
          </div>
        </div>
        <p className={cn('font-semibold', compactCard ? 'line-clamp-3 text-sm' : 'text-[15px]')}>
          {explained ? explained.copy.text : t(style.blurb)}
        </p>
        {!compactCard && better.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="arcade-label text-[11px] text-muted-foreground">
              <Trans>The better line</Trans>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {better.map((m, i) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: a line can repeat a move; its place in the line is the identity
                  key={i}
                  className={cn(
                    'rounded-[9px] border-[3px] border-ink px-2 py-1 text-xs font-black',
                    i === 0 ? 'bg-primary text-ink' : 'bg-ink text-foreground',
                  )}
                >
                  {m.label}
                </span>
              ))}
              <Button size="sm" variant="secondary" onClick={() => onPlayLine(better.map((m) => m.uci))}>
                <Play /> <Trans>Play it</Trans>
              </Button>
            </div>
            <ArrowLegend />
          </div>
        )}
      </div>
    );
  }
  return (
    <Panel className={cn('p-3', !compactCard && 'p-4')} glow={glow} aria-live="polite">
      {body}
    </Panel>
  );
}
