import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { RepertoireCardView, RepertoireLineView, RepertoireNoticeView, RepertoireView } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, Layers, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useLearnSummary } from '@/app/shell/learnSummary';
import { Board8 } from '@/boards/Board8';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { AddFromGame } from './AddFromGame';
import { CompactLearnLine } from './CompactLearnLine';
import { groupLines, lineBadge } from './repertoireView';

const STRIPES = ['var(--primary)', 'var(--accent)', 'var(--candy-yellow)', 'var(--pink)', 'var(--candy-orange)'];

/** `/learn/repertoire` (canvas 16): lines by color, today's reviews with mini boards, and notices from games. */
export function RepertoirePage() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const repertoire = useQuery(trpc.learn.repertoire.get.queryOptions());
  const [adding, setAdding] = useState(false);
  useLearnSummary(t`Your repertoire`);
  const compact = useIsCompact();
  const due = repertoire.data?.dueCount ?? 0;
  if (compact)
    return (
      <CompactLearnLine
        eyebrow={t`Your repertoire`}
        text={t`${plural(due, { one: '# position to review today', other: '# positions to review today' })}`}
      />
    );

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        <span className="arcade-label text-sm text-accent">
          <Trans>Openings · Advanced</Trans>
        </span>
        <h1 className="arcade-title text-[28px] leading-[0.95] md:text-[38px] [@media(max-height:639px)]:text-[30px]">
          <Trans>Your repertoire</Trans>
        </h1>
      </div>
      <Button asChild variant="secondary" size="sm">
        <HrefLink href="/learn/openings">
          <ArrowLeft /> <Trans>Openings</Trans>
        </HrefLink>
      </Button>
    </div>
  );

  if (repertoire.isPending)
    return (
      <div className="flex flex-col gap-3 pt-1">
        {header}
        <Skeleton className="h-80 rounded-3xl" />
      </div>
    );
  if (repertoire.isError)
    return <LoadError error={repertoire.error} notFoundTitle={t`Repertoire not found`} onRetry={() => void repertoire.refetch()} />;
  const view = repertoire.data;

  return (
    <div className="flex flex-col gap-3 pt-1">
      {header}
      {view.lines.length === 0 ? (
        <EmptyState
          illustration="books"
          title={msg`Your repertoire is empty`}
          description={msg`A repertoire is the openings you choose to play. Add a course or a line from one of your games, then review a few positions a day.`}
          action={
            <div className="flex flex-wrap justify-center gap-x-2 gap-y-3">
              <Button asChild>
                <HrefLink href="/learn/openings">
                  <BookOpen /> <Trans>Pick a course</Trans>
                </HrefLink>
              </Button>
              <Button variant="secondary" onClick={() => setAdding(true)}>
                <Plus /> <Trans>Add from a game</Trans>
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(300px,420px)_minmax(0,1fr)]">
          <div className="order-2 flex flex-col gap-3 lg:order-1">
            <Lines view={view} />
            <Button
              variant="secondary"
              className="h-auto min-h-11 max-w-full self-start whitespace-normal py-2 text-left"
              onClick={() => setAdding(true)}
            >
              <Plus /> <Trans>Add a line from one of your games</Trans>
            </Button>
          </div>
          <div className="order-1 flex flex-col gap-3 lg:order-2">
            <DueBanner view={view} />
            {view.due.length > 0 && (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {view.due.slice(0, 2).map((card) => (
                  <li key={`${card.color} ${card.epd}`}>
                    <DueCard card={card} />
                  </li>
                ))}
              </ul>
            )}
            {view.notices.map((n) => (
              <Notice key={n.id} notice={n} />
            ))}
            <SkillProgress view={view} />
            <p className="text-[13px] font-bold text-muted-foreground">
              <Trans>Rok also notices when a game leaves your repertoire, and offers to add the move you should have played.</Trans>
            </p>
          </div>
        </div>
      )}
      <AddFromGame open={adding} onOpenChange={setAdding} />
    </div>
  );
}

function Lines({ view }: { view: RepertoireView }) {
  return (
    <>
      {groupLines(view.lines).map(({ key, color, first, lines }) => (
        <section key={key} className="flex flex-col gap-2">
          <h2 className="arcade-label text-sm text-accent">
            {color === 'black' ? (
              <Trans>As Black</Trans>
            ) : (
              <Trans>
                As White: <span className="normal-case">{first}</span>
              </Trans>
            )}
          </h2>
          <ul className="flex flex-col gap-2">
            {lines.map((line, i) => (
              <li key={line.id}>
                <LineRow line={line} stripe={STRIPES[i % STRIPES.length] as string} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function LineRow({ line, stripe }: { line: RepertoireLineView; stripe: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const remove = useMutation(
    trpc.learn.repertoire.removeLine.mutationOptions({
      onSuccess: (data) => {
        queryClient.setQueryData(trpc.learn.repertoire.get.queryKey(), data);
        void queryClient.invalidateQueries({ queryKey: trpc.learn.openings.courses.queryKey() });
      },
    }),
  );
  const { t } = useLingui();
  const badge = lineBadge(line);
  const { name, positions } = line;
  return (
    <Panel className="flex items-center gap-3 py-2.5 pr-2 pl-3">
      <span className="h-9 w-3 shrink-0 rounded-[4px] border-2 border-ink" style={{ background: stripe }} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="arcade-label truncate text-sm">
          <span className="normal-case">{line.versus}</span> · {line.name}
        </span>
        <span className="truncate text-xs font-bold text-muted-foreground" title={line.pgn}>
          {line.keyMove} · {t`${plural(positions, { one: '# position', other: '# positions' })}`}
        </span>
      </span>
      <Chip tint={badge.tint}>{t(badge.text)}</Chip>
      <ConfirmButton
        variant="ghost"
        size="icon-sm"
        aria-label={t`Remove ${name}`}
        title={t`Remove ${name}?`}
        description={msg`Its positions leave your reviews, unless another line uses them too.`}
        illustration="ghost"
        confirmLabel={msg`Remove`}
        onConfirm={() => remove.mutate({ lineId: line.id })}
      >
        <Trash2 />
      </ConfirmButton>
    </Panel>
  );
}

function DueBanner({ view }: { view: RepertoireView }) {
  const { t } = useLingui();
  const due = view.dueCount;
  const none = due === 0;
  return (
    <Panel className="flex flex-wrap items-center gap-3 p-3.5">
      <Layers className="size-8 shrink-0 text-candy-orange" aria-hidden />
      <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
        <span className="arcade-title text-xl leading-tight md:text-2xl">
          {none ? t`All caught up today` : t`${plural(due, { one: '# position to review today', other: '# positions to review today' })}`}
        </span>
        <span className="text-[13px] font-bold text-muted-foreground">
          <Trans>Positions you get right come back later. Ones you miss come back tomorrow.</Trans>
        </span>
      </span>
      {!none && (
        <Button asChild size="lg">
          <HrefLink href="/learn/repertoire/review">
            <Trans>Review now</Trans>
          </HrefLink>
        </Button>
      )}
    </Panel>
  );
}

function DueCard({ card }: { card: RepertoireCardView }) {
  return (
    <Panel className="flex h-full items-center gap-3 p-3">
      <div className="w-28 shrink-0 sm:w-32">
        <Board8
          fen={card.fen}
          orientation={card.color}
          lastMove={card.lastMove ? { from: card.lastMove.slice(0, 2), to: card.lastMove.slice(2, 4) } : null}
          sounds={false}
          reserve={0}
          className="w-full"
        />
      </div>
      <span className="flex min-w-0 flex-col gap-1.5">
        <span className="arcade-label text-sm leading-tight">{card.title}</span>
        <span className="text-xs font-bold text-muted-foreground">
          {card.color === 'white' ? <Trans>White to move · what do you play?</Trans> : <Trans>Black to move · what do you play?</Trans>}
        </span>
        <Chip tint="orange">
          <Trans>Due today</Trans>
        </Chip>
      </span>
    </Panel>
  );
}

function Notice({ notice }: { notice: RepertoireNoticeView }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const onSuccess = (data: RepertoireView) => queryClient.setQueryData(trpc.learn.repertoire.get.queryKey(), data);
  const dismiss = useMutation(trpc.learn.repertoire.dismiss.mutationOptions({ onSuccess }));
  const add = useMutation(trpc.learn.repertoire.addLine.mutationOptions({ onSuccess }));
  const suggested = notice.suggested?.san;
  return (
    <Panel glow={notice.kind === 'left-line' ? 'orange' : 'sky'} className="flex flex-col gap-2 p-3">
      <span className="flex items-start gap-2">
        <span className="flex-1 text-sm font-bold">{notice.text}</span>
        <Button variant="ghost" size="icon-sm" aria-label={t`Dismiss`} onClick={() => dismiss.mutate({ noticeId: notice.id })}>
          <X />
        </Button>
      </span>
      {notice.kind === 'uncovered' && notice.line && suggested && (
        <Button
          size="sm"
          className="self-start"
          disabled={add.isPending}
          onClick={() =>
            add.mutate({
              kind: 'moves',
              color: notice.color,
              moves: notice.line ?? [],
              name: notice.name,
              source: `notice:${notice.id}`,
            })
          }
        >
          <Plus />{' '}
          <Trans>
            Add <span className="normal-case">{suggested}</span> to my repertoire
          </Trans>
        </Button>
      )}
      {add.isError && <span className="text-xs font-bold text-destructive">{add.error.message}</span>}
    </Panel>
  );
}

function SkillProgress({ view }: { view: RepertoireView }) {
  const { t } = useLingui();
  const { learnedCards, nextLevelAt, level } = view;
  const nextLevel = level + 1;
  const label = nextLevelAt
    ? t`${learnedCards} of ${nextLevelAt} positions learned for level ${nextLevel}`
    : t`${plural(learnedCards, { one: '# position learned', other: '# positions learned' })}`;
  return (
    <Panel className="flex flex-col gap-2 p-3">
      <span className="flex items-center justify-between gap-2">
        <span className="arcade-label flex items-center gap-1 text-xs text-muted-foreground">
          <Trans>Skill: Your repertoire · level {level}</Trans>
          <InfoHint title={msg`Repertoire levels`}>
            <Trans>
              A position counts as learned once you got it right in a review. Levels need 5, 15, 30, 50 and 80 learned positions. Levels
              show in Advanced training.
            </Trans>
          </InfoHint>
        </span>
        <span className="text-xs font-extrabold text-muted-foreground">{label}</span>
      </span>
      <Meter value={view.learnedCards} max={view.nextLevelAt ?? view.learnedCards} label={label} size="sm" tint="star" />
    </Panel>
  );
}
