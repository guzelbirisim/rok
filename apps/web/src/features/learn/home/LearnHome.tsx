import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { LearnOverview } from '@rok/shared';
import { Play } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLearnSummary } from '@/app/shell/learnSummary';
import { RokLogo } from '@/app/shell/RokLogo';
import { LoadError } from '@/features/games/LoadError';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Skeleton } from '@/ui/skeleton';
import { targetHref } from './links';
import { useLearnOverview } from './useLearnOverview';

export type LearnTab = 'school' | 'advanced' | 'practice';

const TABS: { id: LearnTab; label: MessageDescriptor; href: string }[] = [
  { id: 'school', label: msg`School`, href: '/learn?tab=school' },
  { id: 'advanced', label: msg`Advanced`, href: '/learn/advanced' },
  { id: 'practice', label: msg`Practice`, href: '/learn/practice' },
];

/** Loads the overview and frames a Learn tab: the LEARN eyebrow with the three tabs, the title and actions. */
export function LearnHome({
  tab,
  title,
  eyebrow,
  actions,
  children,
}: {
  tab: LearnTab;
  /** Already translated. */
  title: string;
  /** Extra eyebrow text after "Learn", e.g. "After the chess school" (already translated). */
  eyebrow?: string;
  actions?: (overview: LearnOverview) => ReactNode;
  children: (overview: LearnOverview) => ReactNode;
}) {
  const { t } = useLingui();
  const overview = useLearnOverview();
  useLearnSummary(overview.data?.next?.title ?? null);
  const compact = useIsCompact();

  if (compact) return <CompactLearn overview={overview.data} />;

  return (
    <div className="flex flex-col gap-3 pt-1 md:gap-2.5">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="arcade-label text-sm text-accent">
              <Trans>Learn</Trans>
              {eyebrow ? <span className="max-sm:hidden"> · {eyebrow}</span> : null}
            </span>
            <LearnTabs active={tab} />
          </div>
          <h1 className="arcade-title text-[28px] leading-[0.95] md:text-[38px] [@media(max-height:639px)]:text-[30px]">{title}</h1>
        </div>
        {overview.data && actions && <div className="flex flex-wrap items-center gap-2.5">{actions(overview.data)}</div>}
      </div>
      {overview.isPending ? (
        <Skeleton className="h-[min(560px,calc(100dvh-var(--shell-top)-var(--shell-bottom)-7rem))] min-h-64 rounded-3xl" />
      ) : overview.isError ? (
        <LoadError error={overview.error} notFoundTitle={t`Learn is not here`} onRetry={() => void overview.refetch()} />
      ) : (
        children(overview.data)
      )}
    </div>
  );
}

/** Picture-in-picture: what you're learning and your school stars, nothing to tap. */
function CompactLearn({ overview }: { overview: LearnOverview | undefined }) {
  const next = overview?.next?.title;
  const stars = overview?.school.stars ?? 0;
  const maxStars = overview?.school.maxStars ?? 0;
  return (
    <div className="flex h-dvh items-center gap-4 overflow-hidden p-4">
      <RokLogo className="h-18 w-16 shrink-0" />
      <div className="flex min-w-0 flex-col gap-2">
        <span className="arcade-label text-sm text-accent">
          <Trans>Learn</Trans>
        </span>
        <span className="arcade-title line-clamp-2 text-lg leading-tight">
          {next ? <Trans>Learning: {next}</Trans> : <Trans>Chess school</Trans>}
        </span>
        {overview && (
          <span className="arcade-label text-xs text-muted-foreground">
            <Trans>
              {stars} of {maxStars} stars
            </Trans>
          </span>
        )}
      </div>
    </div>
  );
}

function LearnTabs({ active }: { active: LearnTab }) {
  const { t, i18n } = useLingui();
  return (
    <nav aria-label={t`Learn`} className="flex gap-1">
      {TABS.map((tab) => (
        <HrefLink
          key={tab.id}
          href={tab.href}
          aria-current={tab.id === active ? 'page' : undefined}
          className={cn(
            'arcade-label rounded-md px-2 py-1 text-[11px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/60',
            'aria-[current=page]:bg-ink aria-[current=page]:text-foreground',
          )}
        >
          {i18n._(tab.label)}
        </HrefLink>
      ))}
    </nav>
  );
}

/** The Continue button: opens the next lesson or skill level. */
export function ContinueButton({ overview, className }: { overview: LearnOverview; className?: string }) {
  const next = overview.next;
  if (!next) return null;
  return (
    <Button
      asChild
      size="lg"
      className={cn('h-auto min-h-14 whitespace-normal py-2 text-balance text-base uppercase leading-tight', className)}
    >
      <HrefLink href={targetHref(next)}>
        <Play className="fill-current" />
        {next.label}
      </HrefLink>
    </Button>
  );
}
