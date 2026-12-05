import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { REPERTOIRE_LEVEL_CARDS } from '@rok/rules';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, Layers } from 'lucide-react';
import { useLearnSummary } from '@/app/shell/learnSummary';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Term } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { CompactLearnLine } from './CompactLearnLine';

/**
 * The "Your repertoire" skill. It has no exercises of its own: levels fill as repertoire positions are
 * learned in reviews (5, 15, 30, 50 and 80 positions), so this page explains that and links the way in.
 */
export default function RepertoireSkill({ level }: { level: number }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const repertoire = useQuery(trpc.learn.repertoire.get.queryOptions());
  useLearnSummary(t`Your repertoire`);
  const compact = useIsCompact();
  if (compact) return <CompactLearnLine eyebrow={t`Your repertoire`} text={t`Level ${level}`} />;
  if (repertoire.isPending) return <Skeleton className="mt-2 h-80 rounded-3xl" />;
  if (repertoire.isError)
    return <LoadError error={repertoire.error} notFoundTitle={t`Repertoire not found`} onRetry={() => void repertoire.refetch()} />;
  const view = repertoire.data;
  const need = REPERTOIRE_LEVEL_CARDS[level - 1] ?? REPERTOIRE_LEVEL_CARDS[REPERTOIRE_LEVEL_CARDS.length - 1];
  const learned = view.learnedCards;
  const due = view.dueCount;

  return (
    <div className="flex flex-col gap-3 pt-1">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="arcade-label text-sm text-accent">
            <Trans>Learn · Openings · level {level}</Trans>
          </span>
          <h1 className="arcade-title text-[28px] leading-[0.95] md:text-[34px]">
            <Trans>Your repertoire</Trans>
          </h1>
        </div>
        <Button asChild variant="secondary" size="sm">
          <HrefLink href="/learn/advanced">
            <ArrowLeft /> <Trans>Advanced training</Trans>
          </HrefLink>
        </Button>
      </div>
      <Panel className="flex flex-col gap-3 p-4">
        <p className="font-bold">
          <Trans>
            Your <Term id="repertoire">repertoire</Term> is the openings you play. Each level asks for more positions you know by heart:
            answer a position right in a review and it counts as learned.
          </Trans>
        </p>
        <ol className="grid grid-cols-5 gap-2">
          {REPERTOIRE_LEVEL_CARDS.map((cards, i) => ({ cards, i, n: i + 1 })).map(({ cards, i, n }) => (
            <li
              key={cards}
              className={cn(
                'arcade-panel flex flex-col items-center gap-0.5 p-2 text-center',
                i < view.level ? 'bg-primary text-ink' : i === level - 1 && 'ring-4 ring-accent',
              )}
            >
              <span className="arcade-label text-[11px]">{t`Level ${n}`}</span>
              <span className="arcade-title text-lg leading-none">{cards}</span>
            </li>
          ))}
        </ol>
        <span className="flex items-center gap-3">
          <Meter value={view.learnedCards} max={need} label={t`${learned} of ${need} positions learned`} className="flex-1" />
          <span className="shrink-0 text-sm font-extrabold">
            <Trans>
              {learned} of {need}
            </Trans>
          </span>
        </span>
      </Panel>
      <div className="flex flex-wrap gap-x-2 gap-y-4">
        {view.dueCount > 0 && (
          <Button asChild size="lg">
            <HrefLink href="/learn/repertoire/review">
              <Layers /> {t`${plural(due, { one: 'Review # position', other: 'Review # positions' })}`}
            </HrefLink>
          </Button>
        )}
        <Button asChild variant={view.dueCount > 0 ? 'secondary' : 'primary'} size="lg">
          <HrefLink href="/learn/repertoire">
            <Trans>Open your repertoire</Trans>
          </HrefLink>
        </Button>
        <Button asChild variant="secondary" size="lg">
          <HrefLink href="/learn/openings">
            <BookOpen /> <Trans>Add a course</Trans>
          </HrefLink>
        </Button>
      </div>
    </div>
  );
}
