import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { drillStars, kingBox, lessonStars } from '@rok/rules';
import { DRILL_IDS, type DrillId, type EndgameDrillView } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Lightbulb, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Board8 } from '@/boards/Board8';
import { LoadError } from '@/features/games/LoadError';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { Skeleton } from '@/ui/skeleton';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import { StepBar } from '../layout/StepBar';
import type { EndgameEnd } from './endgameRules';
import { DefenseCard, EndLine, playHint, useBoardReserve } from './parts';
import { useEndgameGame } from './useEndgameGame';

const PRACTICE_HREF = '/learn/practice';
export const drillHref = (id: DrillId) => `/learn/drills/${id}`;

/** Endgame drill (canvas 07): four drills against perfect defense, graded in stars. */
export function DrillPage({ id }: { id: string }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const [run, setRun] = useState(0);
  const known = DRILL_IDS.includes(id as DrillId);
  const drill = useQuery({
    ...trpc.learn.endgames.drill.queryOptions({ id: id as DrillId }),
    enabled: known,
    // Each visit and each retry is a fresh start position; keep it stable while playing.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });

  const back = (
    <Button asChild variant="secondary">
      <HrefLink href={PRACTICE_HREF}>
        <ArrowLeft /> <Trans>Practice</Trans>
      </HrefLink>
    </Button>
  );
  if (!known)
    return (
      <EmptyState illustration="ghost" title={t`Drill not found`} description={t`It may have been a typo in the link.`} action={back} />
    );
  if (drill.isError) return <LoadError error={drill.error} notFoundTitle={t`Drill not found`} onRetry={() => void drill.refetch()} />;
  if (!drill.data || drill.isFetching) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  return (
    <DrillRun
      key={`${drill.data.fen}#${run}`}
      drill={drill.data}
      onRetry={() => {
        setRun((r) => r + 1);
        void drill.refetch();
      }}
    />
  );
}

function DrillRun({ drill, onRetry }: { drill: EndgameDrillView; onRetry: () => void }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [started] = useState(Date.now);
  const [stars, setStars] = useState<number | null>(null);
  const record = useMutation(
    trpc.learn.record.mutationOptions({ onSuccess: (data) => queryClient.setQueryData(trpc.learn.overview.queryKey(), data) }),
  );
  const mate = drill.goal === 'mate';

  function onEnd(end: EndgameEnd, moves: number, hints: number) {
    const earned = !end.won ? 0 : drill.goal === 'hold' ? lessonStars(hints) : drillStars(true, moves, drill.par);
    setStars(earned);
    track('endgame', { drill: drill.id, result: !end.won ? 'loss' : drill.goal === 'hold' ? 'draw' : 'win' });
    record.mutate({ item: `drill/${drill.id}`, outcome: end.won ? 'pass' : 'fail', stars: earned, ms: Date.now() - started });
  }

  const game = useEndgameGame({ start: drill.fen, player: drill.player, goal: drill.goal, autoHint: mate, onEnd });
  const reserve = useBoardReserve();
  const box = mate && game.status !== 'over' ? kingBox(game.fen) : null;
  const hint = game.status === 'play' ? playHint(game.fen, game.hint) : null;
  const hintBox = mate && hint ? kingBox(hint.fen) : null;
  const shrinks = !!(box && hintBox && hintBox.size < box.size);

  const hintSan = hint?.san ?? '';
  const coach =
    game.end !== null ? (
      <EndLine end={game.end} />
    ) : hint ? (
      <p className="mt-2 border-t-2 border-ink/40 pt-2">
        <RichText
          text={
            mate
              ? shrinks
                ? t`[[${hintSan}]] shrinks it to the orange line.`
                : t`[[${hintSan}]] brings your king closer.`
              : t`Try [[${hintSan}]].`
          }
        />
      </p>
    ) : null;

  const index = DRILL_IDS.indexOf(drill.id);
  const nextId = DRILL_IDS[index + 1];
  const number = index + 1;
  const drills = DRILL_IDS.length;
  const moves = game.moves;
  const boxSize = box?.size ?? 0;
  const hintBoxSize = hintBox?.size ?? 0;

  return (
    <LearnBoardLayout
      eyebrow={t`Endgame drill · ${number} of ${drills}`}
      title={drill.title}
      summary={drill.title}
      prompt={
        <div className="flex min-h-0 flex-col gap-3">
          <StepBar steps={DRILL_IDS.length} current={index} />
          <CoachBubble text={drill.intro}>{coach}</CoachBubble>
          {game.error && <p className="text-sm font-bold text-pink">{game.error}</p>}
        </div>
      }
      board={
        <Board8
          fen={game.fen}
          orientation={drill.player}
          movable={game.status === 'play' ? drill.player : null}
          onMove={game.onMove}
          lastMove={game.lastMove}
          arrows={
            hint && game.hint ? [{ startSquare: game.hint.slice(0, 2), endSquare: game.hint.slice(2, 4), color: 'rgb(184 255 60)' }] : []
          }
          marks={box ? { bad: box.squares, ...(shrinks && hintBox ? { box: hintBox.squares } : {}) } : undefined}
          reserve={reserve}
        />
      }
      panel={
        <>
          {stars !== null ? (
            <Panel glow={stars > 0 ? 'primary' : undefined} className="flex flex-col items-center gap-2 p-4 text-center">
              <span className="arcade-label text-xs text-muted-foreground">
                {stars > 0 ? <Plural value={moves} one="# move" other="# moves" /> : <Trans>Not this time</Trans>}
              </span>
              <Stars value={stars} size="lg" animate />
              <div className="grid w-full grid-cols-2 gap-2">
                <Button variant="secondary" onClick={onRetry}>
                  <RotateCcw /> {stars > 0 ? <Trans>Again</Trans> : <Trans>Retry</Trans>}
                </Button>
                {nextId ? (
                  <Button asChild>
                    <HrefLink href={drillHref(nextId)}>
                      <Trans>Next</Trans> <ArrowRight />
                    </HrefLink>
                  </Button>
                ) : (
                  <Button asChild>
                    <HrefLink href={PRACTICE_HREF}>
                      <Trans>Done</Trans>
                    </HrefLink>
                  </Button>
                )}
              </div>
            </Panel>
          ) : (
            mate &&
            box && (
              <Panel className="flex flex-col items-center gap-1 p-3 text-center">
                <span className="arcade-label flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Trans>The box</Trans>
                  <InfoHint title={msg`The box`}>
                    {drill.id === 'rook-mate' ? (
                      <Trans>
                        The squares the black king can still reach without crossing the rank or file of your rook. Shrink it every move.
                      </Trans>
                    ) : (
                      <Trans>
                        The squares the black king can still reach without crossing the rank or file of your queen. Shrink it every move.
                      </Trans>
                    )}
                  </InfoHint>
                </span>
                <span className="arcade-title text-4xl leading-none">{boxSize}</span>
                <span className="text-xs font-bold text-muted-foreground">
                  {shrinks && hint && hintBox ? (
                    <Trans>
                      squares left for the king, {hintBoxSize} after {hintSan}
                    </Trans>
                  ) : (
                    <Trans>squares left for the king</Trans>
                  )}
                </span>
              </Panel>
            )
          )}
          <Panel className="flex flex-col gap-1.5 p-3">
            <span className="arcade-label text-xs text-muted-foreground">
              <Trans>Goal · move {moves}</Trans>
            </span>
            <Stars value={3} size="sm" />
            <span className="text-xs font-bold text-muted-foreground">{drill.goalText}</span>
          </Panel>
          {drill.goal !== 'hold' ? (
            <Panel className={cn('p-3 text-xs font-bold', 'bg-pink/15')}>
              <Trans>Careful: if the king has no moves and isn't in check, it's a stalemate and a draw.</Trans>
            </Panel>
          ) : null}
          {drill.goal === 'hold' && <DefenseCard defense={game.defense ?? 'perfect'} />}
          {!mate && game.status === 'play' && (
            <Button
              variant="secondary"
              onClick={game.askHint}
              disabled={!!game.hint}
              className="h-auto min-h-11 w-full whitespace-normal py-2 text-balance"
            >
              <Lightbulb />{' '}
              {game.hint ? <Trans>Hint shown</Trans> : drill.goal === 'hold' ? <Trans>Hint (costs a star)</Trans> : <Trans>Hint</Trans>}
            </Button>
          )}
          <DrillSwitcher current={drill.id} />
        </>
      }
    />
  );
}

const SHORT: Record<DrillId, MessageDescriptor> = {
  'queen-mate': msg`Queen mate`,
  'rook-mate': msg`Rook mate`,
  'king-pawn': msg`King and pawn`,
  'hold-draw': msg`Hold the draw`,
};

/** The four drills as one wrapping grid, so every choice is visible. */
function DrillSwitcher({ current }: { current: DrillId }) {
  const { t, i18n } = useLingui();
  return (
    <nav aria-label={t`Endgame drills`} className="grid grid-cols-2 gap-1.5">
      {DRILL_IDS.map((d) => (
        <Button
          key={d}
          asChild
          size="sm"
          variant={d === current ? 'accent' : 'quiet'}
          className="h-auto min-h-9 justify-center whitespace-normal py-1.5 text-center text-balance"
        >
          <HrefLink href={drillHref(d)} aria-current={d === current ? 'page' : undefined}>
            {i18n._(SHORT[d])}
          </HrefLink>
        </Button>
      ))}
    </nav>
  );
}
