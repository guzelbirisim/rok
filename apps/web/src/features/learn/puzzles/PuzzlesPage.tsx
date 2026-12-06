import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { levelBand } from '@rok/rules';
import {
  bucket,
  PUZZLE_CHIPS,
  PUZZLE_THEMES,
  type PuzzleOutcome,
  type PuzzleProfileView,
  type PuzzleTheme,
  type PuzzleView,
  RATING_EDGES,
} from '@rok/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, Flame, Lightbulb } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { LoadError } from '@/features/games/LoadError';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { EmptyState } from '@/ui/kit/EmptyState';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Skeleton } from '@/ui/skeleton';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { fromGameText, statusText } from './copy';
import { usePuzzlePlayer } from './usePuzzlePlayer';

const RESERVE = 150;

export function parseTheme(value: unknown): PuzzleTheme {
  return (PUZZLE_THEMES as readonly unknown[]).includes(value) ? (value as PuzzleTheme) : 'mix';
}

/** Rated puzzles (canvas 03): theme chips, the puzzle streak, the puzzle level with its last change, Hint. */
export function PuzzlesPage({ theme }: { theme: PuzzleTheme }) {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const navigate = useNavigate();
  // A fresh puzzle on every visit and every Next: never served from cache.
  const next = useQuery({ ...trpc.learn.puzzles.next.queryOptions({ theme }), staleTime: 0, gcTime: 0, refetchOnMount: 'always' });
  const [last, setLast] = useState<{ id: string; profile: PuzzleProfileView; delta: number } | null>(null);
  const result = useMutation({
    ...trpc.learn.puzzles.result.mutationOptions(),
    onSuccess: (res, input) => setLast({ id: input.id, profile: res.profile, delta: res.delta }),
  });
  const puzzle = next.data?.puzzle ?? null;
  // When the shown puzzle appeared, for the attempt time.
  const startedAt = useRef({ id: '', at: 0 });
  useEffect(() => {
    if (puzzle) startedAt.current = { id: puzzle.id, at: performance.now() };
  }, [puzzle]);

  const player = usePuzzlePlayer(puzzle, {
    reserve: RESERVE,
    onDone: (outcome: PuzzleOutcome) => {
      if (!puzzle) return;
      track('puzzle', { rating: bucket(puzzle.rating, RATING_EDGES), solved: outcome !== 'failed', hint: outcome === 'hint' });
      result.mutate({ id: puzzle.id, outcome, ms: Math.round(performance.now() - startedAt.current.at) });
    },
  });

  const profile = last?.profile ?? next.data?.profile ?? null;
  const delta = last && last.id === puzzle?.id ? last.delta : null;
  const finished = player.state === 'solved' || player.state === 'failed';
  const pickTheme = (to: PuzzleTheme) => void navigate({ to: '/learn/puzzles', search: { theme: to }, replace: true });

  if (next.isError) return <LoadError error={next.error} notFoundTitle={t`No puzzles`} onRetry={() => void next.refetch()} />;

  const chips = (
    <div className="flex flex-wrap gap-x-2 gap-y-3">
      {PUZZLE_CHIPS.map((c) => (
        <button
          key={c.theme}
          type="button"
          aria-pressed={c.theme === theme}
          onClick={() => pickTheme(c.theme)}
          className={cn(
            'press-3d arcade-label h-9 rounded-[11px] border-3 border-ink px-3 text-xs',
            c.theme === theme ? 'bg-accent text-accent-foreground' : 'bg-card text-foreground',
          )}
        >
          {i18n._(c.label)}
        </button>
      ))}
    </div>
  );

  const streak = profile?.streak ?? 0;
  const streakPanel = (
    <div className="arcade-panel flex items-center gap-3 px-4 py-3">
      <Flame aria-hidden className={cn('size-6', streak > 0 ? 'fill-warning text-star' : 'text-muted-foreground')} />
      <span className="flex flex-col">
        <span className="arcade-label text-base">
          <Trans>{streak} in a row</Trans>
        </span>
        <span className="text-xs font-bold text-muted-foreground">
          <Trans>puzzle streak</Trans>
        </span>
      </span>
    </div>
  );

  const action = finished ? (
    <Button
      variant="accent"
      size="md"
      className="w-full"
      onClick={() => {
        setLast((l) => (l ? { ...l, delta: 0 } : l));
        void next.refetch();
      }}
      disabled={next.isFetching}
    >
      <Trans>Next puzzle</Trans> <ArrowRight />
    </Button>
  ) : (
    <Button variant="accent" size="md" className="w-full" onClick={player.hint} disabled={player.state !== 'solving' || player.hinted}>
      <Lightbulb /> <Trans>Hint</Trans>
    </Button>
  );

  const status = puzzle ? i18n._(statusText(player.state, player.hinted, delta)) : '';
  const level = profile?.level ?? 600;
  const fromGame = puzzle ? fromGameText(puzzle, Date.now(), i18n.locale) : null;

  return (
    <LearnBoardLayout
      eyebrow={t`Puzzles`}
      title={puzzle ? player.prompt : t`Puzzles`}
      summary={profile ? t`Puzzles, level ${level}` : t`Puzzles`}
      prompt={
        <div className="flex flex-col gap-3">
          <p aria-live="polite" className={cn('text-[15px] font-bold', player.state === 'failed' ? 'text-pink' : 'text-muted-foreground')}>
            {status}
          </p>
          <div className="flex flex-wrap items-center gap-2 lg:hidden">
            <div className="min-w-28 flex-1">{action}</div>
            <Chip tint="sky">
              <Trans>Level {level}</Trans>
            </Chip>
          </div>
          <div className="hidden flex-col gap-3 lg:flex">
            {chips}
            {/* Short windows (Discord's focused view) keep it in the side panel instead. */}
            <div className="[@media(max-height:639px)]:hidden">{streakPanel}</div>
          </div>
        </div>
      }
      board={
        next.isPending ? (
          <Skeleton className="aspect-square w-full max-w-[min(100%,calc(100dvh-150px))] rounded-3xl" />
        ) : puzzle ? (
          player.board
        ) : (
          <EmptyState
            illustration="trophy"
            title={t`You've done every puzzle near your level here`}
            description={t`Try another theme, or Mix for all of them.`}
            action={
              theme === 'mix' ? undefined : (
                <Button variant="accent" onClick={() => pickTheme('mix')}>
                  <Trans>Try Mix</Trans>
                </Button>
              )
            }
          />
        )
      }
      panel={
        <>
          <LevelPanel profile={profile} delta={delta} puzzle={puzzle} />
          <div className="hidden lg:block">{action}</div>
          <div className="hidden [@media(max-height:639px)]:lg:block">{streakPanel}</div>
          {result.isError && <p className="text-sm font-bold text-pink">{errorMessage(result.error)}</p>}
          {fromGame && (
            <div className="arcade-panel flex flex-col gap-1 p-3.5">
              <span className="arcade-label text-sm text-accent">
                <Trans>From your games</Trans>
              </span>
              <p className="text-[13px] font-bold leading-snug text-muted-foreground">{i18n._(fromGame)}</p>
            </div>
          )}
          <div className="flex flex-col gap-3 lg:hidden">
            {chips}
            {streakPanel}
          </div>
        </>
      }
    />
  );
}

function LevelPanel({ profile, delta, puzzle }: { profile: PuzzleProfileView | null; delta: number | null; puzzle: PuzzleView | null }) {
  const { t } = useLingui();
  const level = profile?.level ?? 600;
  const band = levelBand(level);
  const { from, to } = band;
  const rating = puzzle?.rating ?? 0;
  return (
    <div className="arcade-panel flex flex-col gap-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1">
          <span className="arcade-label text-sm text-muted-foreground">
            <Trans>Your puzzle level</Trans>
          </span>
          <InfoHint title={msg`Puzzle level`}>
            <Trans>Solve a puzzle and it goes up, miss one and it drops. Harder puzzles are worth more. Everyone starts at 600.</Trans>
          </InfoHint>
        </span>
        {delta !== null && delta !== 0 && (
          <Chip tint={delta > 0 ? 'primary' : 'pink'} className="animate-star-pop">
            {delta > 0 ? `+${delta}` : delta}
          </Chip>
        )}
      </div>
      <span className="arcade-title text-4xl tabular-nums">{level}</span>
      <Meter value={band.pct} label={t`Progress from ${from} to ${to}`} tint="sky" />
      <span className="text-xs font-bold text-muted-foreground">
        {puzzle && !puzzle.rated ? (
          <Trans>Puzzles from your own games don't change your level.</Trans>
        ) : puzzle ? (
          <Trans>This one is rated {rating}. Puzzles get harder as you solve them.</Trans>
        ) : (
          <Trans>Puzzles get harder as you solve them.</Trans>
        )}
      </span>
    </div>
  );
}
