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
import { useLearnOverview } from '../home/useLearnOverview';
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
  const trpc = useTRPC();
  const overview = useLearnOverview();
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
        <ArrowLeft /> Practice
      </HrefLink>
    </Button>
  );
  if (!known)
    return <EmptyState illustration="ghost" title="Drill not found" description="It may have been a typo in the link." action={back} />;
  const tool = overview.data?.practice.tools.find((t) => t.id === 'drills');
  if (tool && !tool.open)
    return (
      <EmptyState
        illustration="key"
        title="Endgame drills are locked"
        description={tool.note ?? 'Keep going in the chess school.'}
        action={back}
      />
    );
  if (drill.isError) return <LoadError error={drill.error} notFoundTitle="Drill not found" onRetry={() => void drill.refetch()} />;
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

  const coach =
    game.end !== null ? (
      <EndLine end={game.end} />
    ) : hint ? (
      <p className="mt-2 border-t-2 border-ink/40 pt-2">
        <RichText
          text={
            mate
              ? shrinks
                ? `[[${hint.san}]] shrinks it to the orange line.`
                : `[[${hint.san}]] brings your king closer.`
              : `Try [[${hint.san}]].`
          }
        />
      </p>
    ) : null;

  const index = DRILL_IDS.indexOf(drill.id);
  const nextId = DRILL_IDS[index + 1];

  return (
    <LearnBoardLayout
      eyebrow={`Endgame drill · ${index + 1} of ${DRILL_IDS.length}`}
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
              <span className="arcade-label text-xs text-muted-foreground">{stars > 0 ? `${game.moves} moves` : 'Not this time'}</span>
              <Stars value={stars} size="lg" animate />
              <div className="grid w-full grid-cols-2 gap-2">
                <Button variant="secondary" onClick={onRetry}>
                  <RotateCcw /> {stars > 0 ? 'Again' : 'Retry'}
                </Button>
                {nextId ? (
                  <Button asChild>
                    <HrefLink href={drillHref(nextId)}>
                      Next <ArrowRight />
                    </HrefLink>
                  </Button>
                ) : (
                  <Button asChild>
                    <HrefLink href={PRACTICE_HREF}>Done</HrefLink>
                  </Button>
                )}
              </div>
            </Panel>
          ) : (
            mate &&
            box && (
              <Panel className="flex flex-col items-center gap-1 p-3 text-center">
                <span className="arcade-label flex items-center gap-1.5 text-xs text-muted-foreground">
                  The box
                  <InfoHint title="The box">
                    The squares the black king can still reach without crossing the rank or file of your{' '}
                    {drill.id === 'rook-mate' ? 'rook' : 'queen'}. Shrink it every move.
                  </InfoHint>
                </span>
                <span className="arcade-title text-4xl leading-none">{box.size}</span>
                <span className="text-xs font-bold text-muted-foreground">
                  squares left for the king{shrinks && hint && hintBox ? `, ${hintBox.size} after ${hint.san}` : ''}
                </span>
              </Panel>
            )
          )}
          <Panel className="flex flex-col gap-1.5 p-3">
            <span className="arcade-label text-xs text-muted-foreground">Goal · move {game.moves}</span>
            <Stars value={3} size="sm" />
            <span className="text-xs font-bold text-muted-foreground">{drill.goalText}</span>
          </Panel>
          {drill.goal !== 'hold' ? (
            <Panel className={cn('p-3 text-xs font-bold', 'bg-pink/15')}>
              Careful: if the king has no moves and isn't in check, it's a stalemate and a draw.
            </Panel>
          ) : null}
          {drill.goal === 'hold' && <DefenseCard defense={game.defense ?? 'perfect'} />}
          {!mate && game.status === 'play' && (
            <Button variant="secondary" onClick={game.askHint} disabled={!!game.hint} className="w-full">
              <Lightbulb /> {game.hint ? 'Hint shown' : drill.goal === 'hold' ? 'Hint (costs a star)' : 'Hint'}
            </Button>
          )}
          <DrillSwitcher current={drill.id} />
        </>
      }
    />
  );
}

const SHORT: Record<DrillId, string> = {
  'queen-mate': 'Queen mate',
  'rook-mate': 'Rook mate',
  'king-pawn': 'King and pawn',
  'hold-draw': 'Hold the draw',
};

/** The four drills as one wrapping grid, so every choice is visible. */
function DrillSwitcher({ current }: { current: DrillId }) {
  return (
    <nav aria-label="Endgame drills" className="grid grid-cols-2 gap-1.5">
      {DRILL_IDS.map((d) => (
        <Button key={d} asChild size="sm" variant={d === current ? 'accent' : 'quiet'} className="justify-center">
          <HrefLink href={drillHref(d)} aria-current={d === current ? 'page' : undefined}>
            {SHORT[d]}
          </HrefLink>
        </Button>
      ))}
    </nav>
  );
}
