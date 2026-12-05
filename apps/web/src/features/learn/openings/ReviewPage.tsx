import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { type MoveInput, moveToUci, uciToMove } from '@rok/rules';
import type { RepertoireAnswerView, RepertoireCardView } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Chess } from 'chess.js';
import { ArrowLeft, ArrowRight, Check, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Arrow, Board8 } from '@/boards/Board8';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { CoachBubble } from '../layout/CoachBubble';
import { LearnBoardLayout } from '../layout/LearnBoardLayout';
import { RichText } from '../layout/RichText';
import { StepBar } from '../layout/StepBar';
import { ARROW_COLORS, BAD_DROP, backIn } from './trainer';
import { useMoveCheck } from './useMoveCheck';

const BOARD_RESERVE = 150;
/** Cards per review round, so the step bar stays readable. */
const ROUND = 20;
const NEXT_MS = 1100;

/** `/learn/repertoire/review`: today's due positions one by one; play your repertoire move. */
export function ReviewPage() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const [round, setRound] = useState(0);
  // One snapshot per visit: answering moves cards out of "due", but the round keeps its list.
  const due = useQuery({ ...trpc.learn.repertoire.due.queryOptions(), staleTime: Number.POSITIVE_INFINITY, gcTime: 0 });
  if (due.isPending) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  if (due.isError) return <LoadError error={due.error} notFoundTitle={t`Nothing to review`} onRetry={() => void due.refetch()} />;
  if (due.data.length === 0)
    return (
      <EmptyState
        illustration="partyPopper"
        title={msg`Nothing to review today`}
        description={msg`Every position in your repertoire is up to date. Come back tomorrow.`}
        action={
          <Button asChild>
            <HrefLink href="/learn/repertoire">
              <ArrowLeft /> <Trans>Your repertoire</Trans>
            </HrefLink>
          </Button>
        }
      />
    );
  return (
    <Round
      key={round}
      cards={due.data.slice(0, ROUND)}
      onAgain={() => {
        void due.refetch().then(() => setRound((r) => r + 1));
      }}
    />
  );
}

type Answer = { card: RepertoireCardView; result: RepertoireAnswerView; played: string };

function Round({ cards, onAgain }: { cards: RepertoireCardView[]; onAgain: () => void }) {
  const { t, i18n } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const checkMove = useMoveCheck();
  const compact = useIsCompact();
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [verdict, setVerdict] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(timer.current ?? undefined), []);
  const answerMutation = useMutation(
    trpc.learn.repertoire.answer.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.learn.repertoire.get.queryKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.learn.overview.queryKey() });
      },
    }),
  );

  const card = cards[index];
  const done = !card;

  function next() {
    clearTimeout(timer.current ?? undefined);
    setAnswer(null);
    setVerdict(null);
    setIndex((i) => i + 1);
  }

  function onMove(move: MoveInput): boolean {
    if (!card || answer || answerMutation.isPending) return false;
    const uci = moveToUci(move);
    const san = new Chess(card.fen).move(move).san;
    answerMutation.mutate(
      { epd: card.epd, uci },
      {
        onSuccess: (result) => {
          setAnswer({ card, result, played: uci });
          if (result.correct) {
            setRight((n) => n + 1);
            timer.current = setTimeout(next, NEXT_MS);
            return;
          }
          // Was the move bad, or just not the repertoire's? Stockfish has a quick look.
          void checkMove(card.fen, uci).then((drop) => {
            if (drop === null) return;
            const percent = Math.round(drop);
            setVerdict(
              drop >= BAD_DROP
                ? t`Stockfish agrees: [[${san}]] gives away about ${percent}% of your winning chances.`
                : t`Stockfish says [[${san}]] is playable, but it isn't your repertoire move.`,
            );
          });
        },
      },
    );
    return true;
  }

  const expected = answer && !answer.result.correct ? answer.result.expected : [];
  const arrows: Arrow[] = expected.map((m) => ({ startSquare: m.uci.slice(0, 2), endSquare: m.uci.slice(2, 4), color: ARROW_COLORS[0] }));
  const black = card?.color === 'black';
  const total = cards.length;
  const title = card?.title ?? '';
  const shownIndex = Math.min(index + (answer ? 1 : 0), total);
  const position = index + 1;
  const expectedMoves = answer
    ? new Intl.ListFormat(i18n.locale, { type: 'disjunction' }).format(answer.result.expected.map((m) => `[[${m.san}]]`))
    : '';
  const comeBack = answer ? t(backIn(answer.result.inDays)) : '';

  const prompt = compact ? (
    <p className="font-bold">
      {done
        ? t`${right} of ${total} right`
        : answer
          ? answer.result.correct
            ? t`Right!`
            : t`Not this one`
          : black
            ? t`Black to move`
            : t`White to move`}
    </p>
  ) : done ? (
    <CoachBubble text={t`Round done: *${right} of ${total}* right. Right answers come back later, misses tomorrow.`} />
  ) : (
    <div className="flex min-h-0 flex-col gap-3">
      <StepBar steps={cards.length} current={index} />
      <CoachBubble key={`${index}-${answer ? 'a' : 'q'}`} className={cn(answer && !answer.result.correct && 'animate-board-shake')}>
        {!answer ? (
          <RichText text={black ? t`*${title}*. Black to move. What do you play?` : t`*${title}*. White to move. What do you play?`} />
        ) : answer.result.correct ? (
          <p className="text-primary">
            <RichText text={t`Right! ${comeBack}`} />
          </p>
        ) : (
          <>
            <p className="text-destructive">
              <RichText text={t`Your repertoire plays ${expectedMoves}. ${comeBack}`} />
            </p>
            {verdict && (
              <p className="mt-2 text-sm text-muted-foreground">
                <RichText text={verdict} />
              </p>
            )}
          </>
        )}
      </CoachBubble>
    </div>
  );

  const panel = (
    <>
      <Panel className="flex items-center justify-between gap-3 p-3">
        <span className="arcade-label text-sm text-muted-foreground">
          <Trans>
            {shownIndex} of {total}
          </Trans>
        </span>
        <span className="arcade-label flex items-center gap-1 text-sm text-primary">
          <Check className="size-4" aria-hidden /> <Trans>{right} right</Trans>
        </span>
      </Panel>
      {done ? (
        <Button size="lg" onClick={onAgain}>
          <RotateCcw /> <Trans>Check for more</Trans>
        </Button>
      ) : (
        answer && (
          <Button size="lg" onClick={next}>
            <Trans>Next</Trans> <ArrowRight />
          </Button>
        )
      )}
      <Button asChild variant="secondary">
        <HrefLink href="/learn/repertoire">
          <ArrowLeft /> <Trans>Your repertoire</Trans>
        </HrefLink>
      </Button>
    </>
  );

  const shown = card ?? cards[cards.length - 1];
  const last = answer?.played ?? shown?.lastMove ?? null;
  return (
    <LearnBoardLayout
      eyebrow={t`Your repertoire · review`}
      title={done ? t`All done` : t({ message: 'Review', context: 'repertoire' })}
      summary={done ? t`Repertoire review done` : t`Repertoire review, ${position} of ${total}`}
      prompt={prompt}
      board={
        <Board8
          fen={answer ? new Chess(answer.card.fen).move(uciToMove(answer.played)).after : (shown?.fen ?? '')}
          orientation={shown?.color ?? 'white'}
          movable={!done && !answer ? shown?.color : null}
          onMove={onMove}
          lastMove={last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null}
          arrows={arrows}
          reserve={compact ? 16 : BOARD_RESERVE}
          sounds
        />
      }
      panel={panel}
    />
  );
}
